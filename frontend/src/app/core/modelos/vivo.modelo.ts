/**
 * La sala en vivo de una exposición: mientras está abierta, el público envía
 * preguntas y da su estrella desde la página de la exposición.
 */

/**
 * Los estados de una pregunta. Repiten `ESTADOS_PREGUNTA` de
 * `backend/src/modulos/vivo/entidades/pregunta.entidad.ts`: si cambia uno,
 * cambia el otro.
 */
export const ESTADOS_PREGUNTA = ['visible', 'oculta', 'respondida'] as const;
export type EstadoPregunta = (typeof ESTADOS_PREGUNTA)[number];

/** Una pregunta, tal como la devuelve la API: nunca trae la huella de quien la envió. */
export interface PreguntaVivo {
  id: number;
  texto: string;
  /** `null` = «Anónimo». */
  nombre: string | null;
  estado: EstadoPregunta;
  fechaCreado: string;
}

/** Respuesta de `GET /api/vivo/exposiciones/:id`. */
export interface SalaVivo {
  exposicionId: number;
  salaAbierta: boolean;
  estrellas: number;
  /** Si este navegador ya dio su estrella. */
  miEstrella: boolean;
  /** Las que le quedan a este navegador en esta exposición. */
  preguntasRestantes: number;
  /** En orden cronológico; las ocultas solo llegan a quien modera. */
  preguntas: PreguntaVivo[];
}

export interface RecuentoEstrellas {
  estrellas: number;
  miEstrella: boolean;
}

/**
 * Largos máximos: repiten `MAXIMO_TEXTO_PREGUNTA` y `MAXIMO_NOMBRE_PREGUNTA`
 * del backend. Aquí no se resalta nada: el campo no deja escribir más.
 */
export const MAXIMOS_PREGUNTA = { texto: 200, nombre: 35 } as const;

/** Repite `MAXIMO_PREGUNTAS_POR_PERSONA` de `backend/src/modulos/vivo/vivo.service.ts`. */
export const MAXIMO_PREGUNTAS_POR_PERSONA = 3;
