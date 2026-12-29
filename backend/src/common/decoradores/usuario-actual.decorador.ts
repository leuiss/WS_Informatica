import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Rol } from '../enums/rol.enum';

export interface UsuarioAutenticado {
  id: number;
  auth0Id: string;
  correo: string;
  nombreApellido: string;
  rol: Rol;
  /**
   * Edición a la que está vinculado (`usuarios.fk_workshop`).
   *
   * Es lo que convierte «Sólo de su workshop vinculado» de la Tabla RBAC v13 en
   * una comprobación: sin ella, el alcance `EDICION_VINCULADA` no alcanza a
   * nada.
   */
  fkWorkshop: number | null;
  /**
   * Equipo de la organización previa al que pertenece (`usuarios.fk_equipo`).
   * Solo un colaborador lo tiene: es lo que convierte «sólo de su equipo» en
   * una comprobación.
   */
  fkEquipo: number | null;
}

/** Inyecta el usuario resuelto por `GuardJwt` en el controlador. */
export const UsuarioActual = createParamDecorator(
  (campo: keyof UsuarioAutenticado | undefined, contexto: ExecutionContext) => {
    const peticion = contexto.switchToHttp().getRequest();
    const usuario = peticion.usuario as UsuarioAutenticado | undefined;
    return campo && usuario ? usuario[campo] : usuario;
  },
);
