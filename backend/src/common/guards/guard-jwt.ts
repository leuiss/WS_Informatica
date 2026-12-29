import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CLAVE_PUBLICO } from '../decoradores/publico.decorador';
import { AuthService } from '../../modulos/auth/auth.service';

/**
 * Valida el access token emitido por Auth0.
 *
 * Las rutas marcadas con `@Publico()` nunca se cierran: es lo que permite
 * navegar como visitante sin iniciar sesión. Aun así, si traen un token válido
 * se resuelve quién es, para que esas mismas rutas enseñen lo privado —una
 * edición todavía no publicada— a quien tiene permiso para verlo.
 *
 * Para el resto hay dos respuestas distintas, a propósito:
 *  · **401** si falta el token, es inválido o ha caducado.
 *  · **403** si el token es correcto pero la persona no tiene alta en la
 *    plataforma o está desactivada. Ese caso lo lanza `AuthService`.
 */
@Injectable()
export class GuardJwt implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const esPublico = this.reflector.getAllAndOverride<boolean>(CLAVE_PUBLICO, [
      contexto.getHandler(),
      contexto.getClass(),
    ]);

    const peticion = contexto.switchToHttp().getRequest();
    const cabecera: string | undefined = peticion.headers?.authorization;

    if (esPublico) {
      if (cabecera?.startsWith('Bearer ')) {
        try {
          peticion.usuario = (await this.auth.verificarToken(cabecera.slice(7), true)) ?? undefined;
        } catch {
          // Un token caducado o de alguien sin alta no cierra una ruta pública:
          // se sigue atendiendo como a cualquier visitante.
        }
      }
      return true;
    }

    if (!cabecera?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Falta el token de acceso');
    }

    const usuario = await this.auth.verificarToken(cabecera.slice(7));
    if (!usuario) throw new UnauthorizedException('Token inválido o expirado');

    peticion.usuario = usuario;
    return true;
  }
}
