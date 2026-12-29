/**
 * Colores de un evento, que dan su tipo en la línea de tiempo: azul, una
 * charla (tarjeta blanca); rojo, un hito (tarjeta roja). Repiten `COLORES_EVENTO` de
 * `backend/src/modulos/cronograma/entidades/evento-cronograma.entidad.ts`: si
 * cambia uno, cambia el otro. Cada uno es una clase `--<color>` en
 * `workshop.scss`.
 */
export const COLORES_EVENTO = ['azul', 'rojo'] as const;
export type ColorEvento = (typeof COLORES_EVENTO)[number];

/** Una fila de `cronogramas`: un evento del programa de una edición. */
export interface EventoCronograma {
  id: number;
  fkWorkshop: number;
  titulo: string;
  descripcion: string;
  /** Texto libre («15:50»). */
  hora: string;
  /** Posición en el programa. */
  orden: number;
  /** El tipo del evento: charla (azul) o hito (rojo). */
  color: ColorEvento;
}

/**
 * Caracteres mínimos de un evento del programa. Repiten los de `@Length` en
 * `backend/src/modulos/cronograma/dto/crear-evento.dto.ts`: por debajo la API
 * rechazaría el guardado, así que el modo edición no deja enviarlo. Si cambia
 * uno, cambia el otro. La descripción es opcional.
 */
export const MINIMOS_EVENTO = {
  hora: 5,
  titulo: 2,
} as const;

/**
 * Caracteres máximos: los de `@Length` de la hora y el título, y el
 * `@MaxLength` de la descripción, en el mismo DTO. Aquí no resalta nada: el
 * campo directamente no deja escribir más.
 */
export const MAXIMOS_EVENTO = {
  hora: 5,
  titulo: 45,
  descripcion: 100,
} as const;
