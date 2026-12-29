import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { JwksClient } from 'jwks-rsa';
import { Usuario } from '../usuarios/entidades/usuario.entidad';
import { correoIgual } from '../usuarios/correo';
import { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';
import { SesionLocal } from './sesion-local.service';

/**
 * Claim con el correo, que añade una Action del tenant.
 *
 * Los access token que Auth0 emite para una API propia **no** incluyen el
 * correo. Hace falta solo para enlazar la cuenta con su fila la primera vez
 * que alguien entra; después basta con el `sub`.
 */
const CLAIM_CORREO = 'https://workshop.uach.cl/email';
const CLAIM_CORREO_VERIFICADO = 'https://workshop.uach.cl/email_verified';

interface CargaToken {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  [claim: string]: unknown;
}

/**
 * Autenticación con Auth0.
 *
 * Auth0 dice *quién eres*; *qué puedes hacer* lo decide `usuarios.rol` de la
 * base de datos. El rol no se lee del token, sino de la fila del usuario en
 * cada petición: así un cambio de rol surte efecto de inmediato, sin esperar
 * a que caduque la sesión.
 */
@Injectable()
export class AuthService {
  private readonly registro = new Logger(AuthService.name);
  private clienteJwks: JwksClient | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly jwt: JwtService,
    @InjectRepository(Usuario)
    private readonly usuarios: Repository<Usuario>,
    private readonly sesionLocal: SesionLocal,
  ) {}

  private get dominio(): string {
    return this.config.get<string>('auth0.dominio') ?? '';
  }

  private get audiencia(): string {
    return this.config.get<string>('auth0.audiencia') ?? '';
  }

  get configurado(): boolean {
    return Boolean(this.dominio && this.audiencia);
  }

  /**
   * Verifica el access token y devuelve el usuario de la plataforma.
   *
   * Devuelve `null` cuando el token no es válido, y el guard responde 401.
   * Lanza `ForbiddenException` cuando el token es bueno pero la persona no
   * puede entrar —sin alta previa o desactivada—, y el guard responde 403.
   */
  async verificarToken(token: string, rutaPublica = false): Promise<UsuarioAutenticado | null> {
    const avisar = (mensaje: string) =>
      rutaPublica ? this.registro.debug(mensaje) : this.registro.warn(mensaje);

    if (this.sesionLocal.activa) return this.sesionLocal.resolver(token);

    if (!this.configurado) {
      avisar('Auth0 no configurado: el token no se puede comprobar.');
      return null;
    }

    let carga: CargaToken;

    try {
      // El `kid` de la cabecera indica con cuál de las claves del tenant se firmó.
      const completo = this.jwt.decode(token, { complete: true }) as
        | { header?: { kid?: string } }
        | null;

      const kid = completo?.header?.kid;
      if (!kid) return null;

      carga = await this.jwt.verifyAsync<CargaToken>(token, {
        publicKey: await this.obtenerClaveFirmante(kid),
        algorithms: ['RS256'],
        audience: this.audiencia,
        issuer: `https://${this.dominio}/`,
      });
    } catch (error) {
      avisar(`Token rechazado: ${(error as Error).message}`);
      return null;
    }

    return this.resolverUsuario(carga);
  }

  /** Clave pública del JWKS del tenant; `jwks-rsa` la cachea por `kid`. */
  private async obtenerClaveFirmante(kid: string): Promise<string> {
    this.clienteJwks ??= new JwksClient({
      jwksUri: `https://${this.dominio}/.well-known/jwks.json`,
      cache: true,
      cacheMaxAge: 10 * 60 * 1000,
      rateLimit: true,
      jwksRequestsPerMinute: 10,
    });

    const clave = await this.clienteJwks.getSigningKey(kid);
    return clave.getPublicKey();
  }

  /**
   * Traduce un token válido en un usuario de la plataforma.
   *
   * **Nunca crea usuarios.** Solo el administrador da de alta, así que un
   * token legítimo de alguien que no tiene fila propia se rechaza: eso es lo
   * que impide que cualquiera se registre por su cuenta.
   */
  private async resolverUsuario(carga: CargaToken): Promise<UsuarioAutenticado> {
    const sub = carga.sub ?? '';
    if (!sub) throw new ForbiddenException('El token no identifica a ningún usuario');

    let usuario = await this.usuarios.findOne({ where: { auth0Id: sub } });

    // Primer inicio de sesión: la fila ya existe porque la creó el
    // administrador, pero todavía no está enlazada con la cuenta de Auth0.
    // Solo se enlaza una fila que aún no lo está: si ya pertenece a otra
    // cuenta de Auth0, una segunda con el mismo correo (otra conexión, una
    // red social habilitada por descuido) no puede quedarse con ella.
    if (!usuario) {
      const correo = String(carga[CLAIM_CORREO] ?? carga.email ?? '').trim();
      const verificado = carga[CLAIM_CORREO_VERIFICADO] ?? carga.email_verified;

      if (correo) {
        usuario = await this.usuarios.findOne({
          where: { correo: correoIgual(correo), auth0Id: IsNull() },
        });

        if (usuario && verificado !== true) {
          this.registro.warn(
            verificado === undefined
              ? `El token de «${sub}» no dice si su correo está verificado: revisa la Action de Auth0 (README, «Configuración de servicios externos» › «Auth0»). No se enlaza`
              : `«${sub}» no tiene el correo verificado en Auth0: no se enlaza`,
          );
          throw new ForbiddenException(
            'Tu correo todavía no está verificado. Establece tu contraseña con el enlace que te entregó el administrador, o pídele uno nuevo.',
          );
        }

        if (usuario) {
          usuario.auth0Id = sub;
          await this.usuarios.save(usuario);
          this.registro.log(`Cuenta de Auth0 enlazada con el usuario ${usuario.id}`);
        } else if (await this.usuarios.existsBy({ correo: correoIgual(correo) })) {
          this.registro.warn(
            `«${sub}» trae el correo de un usuario ya enlazado con otra cuenta de Auth0: no se enlaza`,
          );
        }
      }
    }

    if (!usuario) {
      this.registro.warn(`Acceso denegado a «${sub}»: no tiene alta en la plataforma`);
      throw new ForbiddenException(
        'Tu cuenta no está dada de alta en la plataforma. Solicítalo al administrador.',
      );
    }

    if (!usuario.estado) {
      this.registro.warn(`Acceso denegado al usuario ${usuario.id}: cuenta desactivada`);
      throw new ForbiddenException('Tu cuenta está desactivada');
    }

    return {
      id: usuario.id,
      auth0Id: sub,
      correo: usuario.correo,
      nombreApellido: usuario.nombreApellido,
      rol: usuario.rol,
      fkWorkshop: usuario.fkWorkshop,
      fkEquipo: usuario.fkEquipo,
    };
  }
}
