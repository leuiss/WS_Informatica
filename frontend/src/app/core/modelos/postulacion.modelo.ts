import { LARGO_FONO, LARGO_NOMBRE_APELLIDO, MAXIMO_CORREO } from '../utilidades/contacto';

/** Qué propone quien postula. */
export type ModalidadPostulacion = 'exposicion' | 'taller';

/**
 * En qué punto de la revisión está. Nace «pendiente» (nota 2 de la Tabla RBAC
 * v13) y de ahí solo se mueve a aceptada o rechazada.
 */
export type EstadoPostulacion = 'pendiente' | 'aceptada' | 'rechazada';

/** Una fila de `postulaciones`, tal como la devuelve la API. */
export interface Postulacion {
  id: number;
  nombreApellido: string;
  correo: string;
  fono: string | null;
  /** Empresa, institución o «Tesista». */
  organizacion: string;
  modalidad: ModalidadPostulacion;
  titulo: string;
  resumen: string;
  /** Solo tiene sentido en los talleres. */
  requisitos: string | null;
  estado: EstadoPostulacion;
  fechaCreado: string;
  fkWorkshop: number;
  /** La edición a la que se postula; el listado de revisión la trae resumida. */
  workshop?: { id: number; titulo: string; fecha: string; ordenVisual: number } | null;
}

export interface Convocatoria {
  id: number;
  titulo: string;
  postulacionesAbiertas: boolean;
}

/** Lo que envía el formulario público: ni el estado ni la fecha son suyos. */
export type NuevaPostulacion = Omit<
  Postulacion,
  'id' | 'estado' | 'fechaCreado' | 'workshop'
>;

/**
 * Caracteres de cada campo del formulario: los `@Length` de
 * `backend/src/modulos/postulaciones/dto/crear-postulacion.dto.ts`. El
 * formulario no se envía fuera de ellos, porque la API lo rechazaría. Si
 * cambia uno, cambia el otro. Teléfono y requisitos son opcionales: su mínimo
 * vale solo si se escriben.
 */
export const MINIMOS_POSTULACION = {
  nombreApellido: LARGO_NOMBRE_APELLIDO.minimo, fono: LARGO_FONO.minimo, organizacion: 2, titulo: 4, resumen: 50,
} as const;
export const MAXIMOS_POSTULACION = {
  nombreApellido: LARGO_NOMBRE_APELLIDO.maximo, correo: MAXIMO_CORREO, fono: LARGO_FONO.maximo,
  organizacion: 50, titulo: 60, resumen: 300, requisitos: 300,
} as const;

export const MODALIDADES: { valor: ModalidadPostulacion; etiqueta: string }[] = [
  { valor: 'exposicion', etiqueta: 'Exposición' },
  { valor: 'taller', etiqueta: 'Taller' },
];

export const ESTADOS: { valor: EstadoPostulacion; etiqueta: string }[] = [
  { valor: 'pendiente', etiqueta: 'Pendiente' },
  { valor: 'aceptada', etiqueta: 'Aceptada' },
  { valor: 'rechazada', etiqueta: 'Rechazada' },
];

export function etiquetaModalidad(modalidad: ModalidadPostulacion): string {
  return MODALIDADES.find((m) => m.valor === modalidad)?.etiqueta ?? modalidad;
}

export function etiquetaEstado(estado: EstadoPostulacion): string {
  return ESTADOS.find((e) => e.valor === estado)?.etiqueta ?? estado;
}
