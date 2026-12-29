/** Una fila de `workshops`: una edición completa e independiente. */
export interface Workshop {
  id: number;
  /** «Primavera 2025»: los listados lo enseñan tras «Workshop» (`etiquetaEdicion`). */
  titulo: string;
  /** Fecha del evento, en ISO 8601. */
  fecha: string;
  lugar: string;
  /**
   * El «ojo» de «Todas las ediciones»: pública (`true`) o privada.
   *
   * Junto con `ordenVisual` decide qué edición anuncia el menú: la última de
   * entre las públicas.
   */
  estado: boolean;
  /** Posición de la edición (`orden_visual`): la 1 es la primera y la más alta, la última. */
  ordenVisual: number;
  /** Si está transmitiendo en vivo (`en_vivo`): el halo rojo del botón «Transmisión». */
  enVivo: boolean;
  /** Identificador de URL, p.ej. "workshop-2026". */
  slug: string;
  descripcion: string | null;
  /** Ruta de la imagen de portada. */
  imagen: string | null;
  /** Enlace a la transmisión en vivo en YouTube (`enlace_ytb`), o `null` si no hay. */
  enlaceYtb: string | null;
  /** Postulaciones abiertas (`true`) o cerradas (columna `postulaciones`). */
  postulacionesAbiertas: boolean;
  /** Inscripciones abiertas (`true`) o cerradas (columna `inscripciones`). */
  inscripcionesAbiertas: boolean;
  fechaCreado: string;
  fechaModificado: string;
}

/**
 * Caracteres que exigen el título y el lugar de una edición. Repiten los
 * `@Length` de `backend/src/modulos/workshops/dto/crear-workshop.dto.ts`: por
 * debajo la API rechazaría el guardado, así que el modo edición no deja
 * enviarlo, y por encima el campo no deja escribir más. Si cambia uno, cambia
 * el otro.
 */
export const MINIMOS_EDICION = { titulo: 4, lugar: 2 } as const;
export const MAXIMOS_EDICION = { titulo: 20, lugar: 70 } as const;

/**
 * Cómo se nombra una edición en las listas: «Workshop Primavera 2025». El
 * título distingue dos ediciones del mismo año; ya no hay número de edición.
 */
export function etiquetaEdicion(edicion: Pick<Workshop, 'titulo'>): string {
  return `Workshop ${edicion.titulo}`;
}

/**
 * Para ordenar ediciones de la última a la primera, como las deja el
 * administrador en «Todas las ediciones» y como las da la API
 * (`orden_visual DESC`).
 */
export function porOrdenDescendente(a: { ordenVisual: number }, b: { ordenVisual: number }): number {
  return b.ordenVisual - a.ordenVisual;
}
