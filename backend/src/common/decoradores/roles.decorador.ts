import { SetMetadata } from '@nestjs/common';
import { Accion } from '../enums/accion.enum';

export const CLAVE_ACCION = 'accionRequerida';

/**
 * Restringe una ruta según la matriz RBAC.
 *
 * Con varias acciones basta con tener una. Sirve para las rutas que usan dos
 * personas distintas —un organizador edita los talleres de su edición con
 * `instancia.modificar`; su tallerista, solo el suyo con
 * `tallerista.modificar`—: sobre qué registro puede cada uno lo decide después
 * el servicio.
 */
export const RequierePermiso = (...acciones: Accion[]) => SetMetadata(CLAVE_ACCION, acciones);
