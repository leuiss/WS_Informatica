import { UsuarioAutenticado } from '../decoradores/usuario-actual.decorador';
import { Accion } from '../enums/accion.enum';
import { asegurarSobreActividad } from './alcance';

/** Lo que hace falta saber de un taller o una exposición para decidir. */
export interface ActividadProtegida {
  fkWorkshop: number;
  /** Cuenta asignada, o `null` si todavía no tiene. */
  asignadoId: number | null;
}

/**
 * Quién puede tocar una exposición o un taller, según la Tabla RBAC v13.
 *
 * Tres columnas de la misma fila: la persona asignada sobre la suya («sólo de
 * su taller» / «sólo de su exposición»), el organizador sobre las de la
 * edición a la que está vinculado, y el administrador sobre todas.
 *
 * `accion` distingue la fila: `*_MODIFICAR` para la ficha y `*_ARCHIVOS` para
 * subir o borrar sus documentos. Hoy comparten celda, pero son filas distintas
 * de la tabla y pueden dejar de coincidir.
 */
export function asegurarEdicionDeActividad(
  usuario: UsuarioAutenticado | undefined,
  accion: Accion,
  actividad: ActividadProtegida,
  recurso: string,
): void {
  asegurarSobreActividad(usuario, accion, actividad.fkWorkshop, actividad.asignadoId, recurso);
}
