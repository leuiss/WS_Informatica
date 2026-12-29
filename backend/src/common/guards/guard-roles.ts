import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CLAVE_ACCION } from '../decoradores/roles.decorador';
import { CLAVE_PUBLICO } from '../decoradores/publico.decorador';
import { Accion, rolPuede } from '../enums/accion.enum';
import { UsuarioAutenticado } from '../decoradores/usuario-actual.decorador';

/** Aplica la matriz RBAC sobre el usuario ya autenticado. */
@Injectable()
export class GuardRoles implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(contexto: ExecutionContext): boolean {
    const esPublico = this.reflector.getAllAndOverride<boolean>(CLAVE_PUBLICO, [
      contexto.getHandler(),
      contexto.getClass(),
    ]);
    if (esPublico) return true;

    const acciones = this.reflector.getAllAndOverride<Accion[]>(CLAVE_ACCION, [
      contexto.getHandler(),
      contexto.getClass(),
    ]);

    if (!acciones?.length) return true;

    const usuario = contexto.switchToHttp().getRequest().usuario as UsuarioAutenticado | undefined;
    if (!usuario) throw new ForbiddenException('Sesión no resuelta');

    // Basta con una de las acciones indicadas.
    if (!acciones.some((accion) => rolPuede(usuario.rol, accion))) {
      throw new ForbiddenException(
        `El rol «${usuario.rol}» no puede ejecutar «${acciones.join('» ni «')}»`,
      );
    }

    return true;
  }
}
