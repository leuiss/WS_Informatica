import { LARGO_NOMBRE_APELLIDO } from '../utilidades/contacto';

/**
 * Las opciones del formulario de inscripción a una edición. Repiten
 * `GENEROS_INSCRIPCION` y `OCUPACIONES_INSCRIPCION` de
 * `backend/src/modulos/workshops/entidades/inscripcion-workshop.entidad.ts`:
 * si cambia uno, cambia el otro.
 */
export const GENEROS_INSCRIPCION = ['Femenino', 'Masculino', 'Otro', 'Prefiero no decirlo'] as const;
export type GeneroInscripcion = (typeof GENEROS_INSCRIPCION)[number];

/** Lo que guarda `inscripciones.ocupacion`, tras el «Soy:» del formulario. */
export const OCUPACIONES_INSCRIPCION = ['estudiante-media', 'estudiante-universitario', 'profesional', 'otro'] as const;
export type OcupacionInscripcion = (typeof OCUPACIONES_INSCRIPCION)[number];

/** Caracteres del nombre y apellido: los de `@Length` en `InscribirseWorkshopDto`. */
export const MINIMOS_INSCRIPCION = { nombreApellido: LARGO_NOMBRE_APELLIDO.minimo } as const;
export const MAXIMOS_INSCRIPCION = { nombreApellido: LARGO_NOMBRE_APELLIDO.maximo } as const;

/** La edad que se admite: los `@Min` y `@Max` del mismo DTO. */
export const EDAD_INSCRIPCION = { minima: 1, maxima: 99 } as const;

/** Lo que envía el formulario: la edición va en la ruta y la fecha la pone el servidor. */
export interface NuevaInscripcion {
  nombreApellido: string;
  genero: GeneroInscripcion;
  edad: number;
  ocupacion: OcupacionInscripcion;
}

/**
 * La edad en la inscripción a un taller: de dos cifras como mucho. Repite los
 * `@Min`/`@Max` de `InscribirseDto` (`modulos/talleres`) y el
 * `chk_talleres_inscrip_edad` de la tabla: si cambia uno, cambia el otro.
 */
export const EDAD_INSCRIPCION_TALLER = { minima: 1, maxima: 99 } as const;

/**
 * Lo que envía el formulario de inscripción a un taller: lo de una edición,
 * más el correo y un WhatsApp opcional. El taller va en la ruta.
 */
export interface NuevaInscripcionTaller extends NuevaInscripcion {
  correo: string;
  fono: string | null;
  cumpleRequisitos: boolean;
}

/**
 * Una fila de `talleres_inscrip`, tal como la devuelve
 * `GET /api/talleres/:id/inscripciones` («Ver inscripciones al taller»).
 */
export interface InscripcionDeTaller extends Omit<NuevaInscripcionTaller, 'cumpleRequisitos'> {
  cumpleRequisitos: boolean | null;
  id: number;
  fechaInscrito: string;
  fkTaller: number;
}

/** Una fila de `inscripciones`, tal como la devuelve la API. */
export interface InscripcionWorkshop extends NuevaInscripcion {
  id: number;
  fechaInscrito: string;
  fkWorkshop: number;
}

/**
 * Una edición con sus inscripciones, de la última a la primera, como las
 * devuelve `GET /api/workshops/inscripciones`. De la edición, solo lo que la
 * nombra y la ordena.
 */
export interface EdicionConInscripciones {
  id: number;
  titulo: string;
  fecha: string;
  estado: boolean;
  /** La API ordena por él. */
  ordenVisual: number;
  inscripciones: InscripcionWorkshop[];
}

/** Cómo se lee la ocupación guardada: la opción sin el «Soy». */
export const ETIQUETAS_OCUPACION: Record<OcupacionInscripcion, string> = {
  'estudiante-media': 'Estudiante de media',
  'estudiante-universitario': 'Estudiante universitario',
  profesional: 'Profesional',
  otro: 'Otro',
};

export const OPCIONES_REQUISITOS = [
  { valor: true, etiqueta: 'Cumplo con los requisitos/materiales que solicita el taller' },
  { valor: false, etiqueta: 'No cumplo total o parcialmente con los requisitos/materiales que solicita el taller' },
] as const;

export function etiquetaRequisitos(cumple: boolean | null): string {
  if (cumple === null) return '—';
  return cumple ? 'Cumple' : 'No cumple';
}
