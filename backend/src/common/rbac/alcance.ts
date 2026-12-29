import { ForbiddenException } from '@nestjs/common';
import { UsuarioAutenticado } from '../decoradores/usuario-actual.decorador';
import { Accion, Alcance, alcanceDe } from '../enums/accion.enum';

/**
 * La mitad del RBAC que el guard no puede resolver.
 *
 * `GuardRoles` solo sabe el rol y la acción, así que cierra la ruta a quien no
 * tiene la acción en ninguna medida. Pero la tabla limita casi todo lo del
 * organizador a «su workshop vinculado» y lo del tallerista o expositor a «su»
 * actividad, y eso exige conocer el registro concreto: se comprueba aquí,
 * dentro del servicio, con la edición y la persona asignada ya cargadas.
 */

/**
 * ¿Puede ejecutar la acción sobre esta edición?
 *
 * `ACTIVIDAD_PROPIA` responde `false` a propósito: quien solo alcanza a su
 * taller o su exposición no alcanza a la edición entera, y para decidir sobre
 * una actividad concreta está `puedeSobreActividad`.
 */
export function puedeEnEdicion(
  usuario: UsuarioAutenticado | undefined,
  accion: Accion,
  workshopId: number | null | undefined,
): boolean {
  if (!usuario) return false;

  switch (alcanceDe(usuario.rol, accion)) {
    case Alcance.TODO:
      return true;
    case Alcance.EDICION_VINCULADA:
      // Un organizador (o un colaborador) sin edición vinculada no alcanza a
      // ninguna: es el estado seguro mientras el administrador no le asigne la suya.
      return usuario.fkWorkshop !== null && usuario.fkWorkshop === workshopId;
    default:
      return false;
  }
}

/**
 * ¿Puede ejecutar la acción sobre esta actividad (un taller o una exposición)?
 *
 * Reúne las tres columnas de una misma fila de la tabla: la persona asignada
 * sobre la suya, el organizador sobre las de su edición y el administrador
 * sobre todas.
 */
export function puedeSobreActividad(
  usuario: UsuarioAutenticado | undefined,
  accion: Accion,
  workshopId: number | null | undefined,
  asignadoId: number | null,
): boolean {
  if (!usuario) return false;
  if (alcanceDe(usuario.rol, accion) === Alcance.ACTIVIDAD_PROPIA) {
    return asignadoId !== null && asignadoId === usuario.id;
  }
  return puedeEnEdicion(usuario, accion, workshopId);
}

/** Lo que hace falta saber de un equipo de la organización previa para decidir. */
export interface EquipoProtegido {
  id: number;
  fkWorkshop: number;
}

/**
 * ¿Puede ejecutar la acción sobre este equipo de la organización previa?
 *
 * Reúne las tres columnas de la fila: el colaborador sobre el suyo
 * (`usuarios.fk_equipo`), el organizador sobre los de su edición y el
 * administrador sobre todos.
 */
export function puedeEnEquipo(
  usuario: UsuarioAutenticado | undefined,
  accion: Accion,
  equipo: EquipoProtegido,
): boolean {
  if (!usuario) return false;
  if (alcanceDe(usuario.rol, accion) === Alcance.EQUIPO_PROPIO) {
    return usuario.fkEquipo !== null && usuario.fkEquipo === equipo.id && usuario.fkWorkshop === equipo.fkWorkshop;
  }
  return puedeEnEdicion(usuario, accion, equipo.fkWorkshop);
}

/** Corta con 403 si no alcanza a este equipo. */
export function asegurarEnEquipo(
  usuario: UsuarioAutenticado | undefined,
  accion: Accion,
  equipo: EquipoProtegido,
  recurso: string,
): void {
  if (puedeEnEquipo(usuario, accion, equipo)) return;
  throw new ForbiddenException(motivo(usuario, accion, recurso));
}

/** Corta con 403 si no alcanza a esta edición. */
export function asegurarEnEdicion(
  usuario: UsuarioAutenticado | undefined,
  accion: Accion,
  workshopId: number | null | undefined,
  recurso: string,
): void {
  if (puedeEnEdicion(usuario, accion, workshopId)) return;
  throw new ForbiddenException(motivo(usuario, accion, recurso));
}

/** Corta con 403 si no alcanza a esta actividad. */
export function asegurarSobreActividad(
  usuario: UsuarioAutenticado | undefined,
  accion: Accion,
  workshopId: number | null | undefined,
  asignadoId: number | null,
  recurso: string,
): void {
  if (puedeSobreActividad(usuario, accion, workshopId, asignadoId)) return;
  throw new ForbiddenException(motivo(usuario, accion, recurso));
}

/**
 * Por qué se rechaza. Distinguir el límite de alcance del «no puedes» a secas
 * evita que un organizador crea que le falta el rol cuando lo que le falta es
 * estar vinculado a esa edición.
 */
function motivo(
  usuario: UsuarioAutenticado | undefined,
  accion: Accion,
  recurso: string,
): string {
  switch (usuario && alcanceDe(usuario.rol, accion)) {
    case Alcance.EDICION_VINCULADA:
      return usuario?.fkWorkshop == null
        ? `No tienes ninguna edición vinculada: pide al administrador que te asigne la suya para gestionar ${recurso}`
        : `${recurso} no pertenece a la edición a la que estás vinculado`;
    case Alcance.ACTIVIDAD_PROPIA:
      return `Solo puedes gestionar ${recurso} si figuras como la persona asignada`;
    case Alcance.EQUIPO_PROPIO:
      return `Solo puedes gestionar ${recurso} si eres parte de ese equipo`;
    default:
      return `No tienes permiso para gestionar ${recurso}`;
  }
}
