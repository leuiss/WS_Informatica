import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'node:crypto';

interface RespuestaToken {
  access_token: string;
  expires_in: number;
}

interface UsuarioAuth0 {
  user_id: string;
}

/**
 * Cliente de la Management API de Auth0.
 *
 * Lo usa la gestión de usuarios: como la plataforma no permite registro
 * público, la cuenta la crea el administrador desde aquí, y desde aquí se
 * reflejan después su nombre y su bloqueo. Usa las credenciales M2M
 * (`AUTH0_M2M_*`), que son distintas de las de la aplicación web.
 *
 * No hay dependencias nuevas: Node 22 ya trae `fetch`.
 */
@Injectable()
export class Auth0Gestion {
  private readonly registro = new Logger(Auth0Gestion.name);
  private token = '';
  private caducaEn = 0;

  constructor(private readonly config: ConfigService) {}

  private get dominio(): string {
    return this.config.get<string>('auth0.dominio') ?? '';
  }

  private get clienteId(): string {
    return this.config.get<string>('auth0.m2mClienteId') ?? '';
  }

  private get clienteSecreto(): string {
    return this.config.get<string>('auth0.m2mClienteSecreto') ?? '';
  }

  private get conexion(): string {
    return this.config.get<string>('auth0.conexion') ?? 'Username-Password-Authentication';
  }

  get configurado(): boolean {
    return Boolean(this.dominio && this.clienteId && this.clienteSecreto) && !this.config.get<boolean>('modoLocal');
  }

  /**
   * Crea la cuenta en Auth0 y devuelve su identificador.
   *
   * Si ya existía —porque alguien la creó a mano en el panel— se reutiliza en
   * vez de fallar: lo que importa es que la fila local quede enlazada.
   */
  async crearOEnlazar(correo: string, nombreApellido: string): Promise<string> {
    const existente = await this.buscarPorCorreo(correo);
    if (existente) {
      this.registro.log(`La cuenta de Auth0 de ${correo} ya existía: se reutiliza`);
      return existente;
    }

    const creado = await this.llamar<UsuarioAuth0>('users', {
      method: 'POST',
      body: JSON.stringify({
        email: correo,
        name: nombreApellido,
        connection: this.conexion,
        // Nadie llega a usarla: la persona establece la suya con el enlace.
        password: `${randomBytes(24).toString('base64url')}aA1!`,
        verify_email: false,
      }),
    });

    return creado.user_id;
  }

  async buscarPorCorreo(correo: string): Promise<string | null> {
    const encontrados = await this.llamar<UsuarioAuth0[]>(
      `users-by-email?email=${encodeURIComponent(correo.toLowerCase())}`,
      { method: 'GET' },
    );
    return encontrados[0]?.user_id ?? null;
  }

  /** Enlace de un solo uso para que la persona establezca su contraseña. */
  async enlaceParaContrasena(userId: string): Promise<string> {
    const respuesta = await this.llamar<{ ticket: string }>('tickets/password-change', {
      method: 'POST',
      body: JSON.stringify({ user_id: userId, mark_email_as_verified: true }),
    });
    return respuesta.ticket;
  }

  /**
   * El mismo campo que se fija al crear la cuenta. Con las cuentas de usuario
   * y contraseña se queda así; en una social (Google…), Auth0 puede volver a
   * pisarlo con el del proveedor en cada inicio de sesión.
   */
  async actualizarNombre(userId: string, nombreApellido: string): Promise<void> {
    await this.llamar(`users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ name: nombreApellido }),
    });
  }

  /** Refuerza la baja: la plataforma ya rechaza a los inactivos por su cuenta. */
  async bloquear(userId: string, bloqueado: boolean): Promise<void> {
    await this.llamar(`users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ blocked: bloqueado }),
    });
  }

  /** Token de la Management API, cacheado hasta un minuto antes de caducar. */
  private async obtenerToken(): Promise<string> {
    if (this.token && Date.now() < this.caducaEn) return this.token;

    const respuesta = await fetch(`https://${this.dominio}/oauth/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        grant_type: 'client_credentials',
        client_id: this.clienteId,
        client_secret: this.clienteSecreto,
        audience: `https://${this.dominio}/api/v2/`,
      }),
    });

    if (!respuesta.ok) {
      this.registro.error(`Auth0 no entregó el token de gestión (${respuesta.status})`);
      throw new InternalServerErrorException(
        'No se pudo contactar con Auth0 para crear la cuenta.',
      );
    }

    const datos = (await respuesta.json()) as RespuestaToken;
    this.token = datos.access_token;
    this.caducaEn = Date.now() + (datos.expires_in - 60) * 1000;
    return this.token;
  }

  private async llamar<T>(ruta: string, opciones: RequestInit): Promise<T> {
    const respuesta = await fetch(`https://${this.dominio}/api/v2/${ruta}`, {
      ...opciones,
      headers: {
        authorization: `Bearer ${await this.obtenerToken()}`,
        'content-type': 'application/json',
      },
    });

    if (!respuesta.ok) {
      const detalle = await respuesta.text();
      this.registro.error(`Management API ${respuesta.status} en «${ruta}»: ${detalle}`);
      throw new InternalServerErrorException(
        `Auth0 rechazó la operación (${respuesta.status}). Revisa los permisos de la aplicación M2M.`,
      );
    }

    return respuesta.status === 204 ? (undefined as T) : ((await respuesta.json()) as T);
  }
}
