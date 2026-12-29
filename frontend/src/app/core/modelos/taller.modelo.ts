import { Archivo } from './archivo.modelo';

/** Una fila de `talleres`, con sus cupos ocupados y sus documentos. */
export interface Taller {
  id: number;
  fkWorkshop: number;
  /**
   * Cuenta de tallerista asignada, o `null`. Es opcional y solo da permisos:
   * esa persona puede afinar la información y subir sus documentos.
   */
  fkTallerista: number | null;
  /** Nombre de quien dicta el taller, tal como se muestra. */
  nomTalleristas: string;
  titulo: string;
  /** Resumen de la tarjeta del taller y de su página. */
  descripcion: string;
  /** ISO 8601, o `null` mientras esté «Por definir». */
  fecha: string | null;
  /** `null` mientras esté «Por definir». */
  lugar: string | null;
  etiquetas: string[];
  /** Contacto público, o `null` si aún no se conoce. */
  correo: string | null;
  fono: string | null;
  imgTallerista1: string | null;
  /**
   * Segunda foto, para cuando lo dictan dos personas. Solo visual: el
   * encargado (`fkTallerista`) sigue siendo uno.
   */
  imgTallerista2: string | null;
  maxCupos: number;
  /** Cupos ocupados. No es columna: la API cuenta las inscripciones. */
  inscritos: number;
  /** Requisitos o material necesario, como párrafo libre. */
  requisitos: string | null;
  /** Inscripciones abiertas (`true`) o cerradas. */
  estado: boolean;
  /** Archivos adjuntos (`archivos.fk_taller`). */
  documentos: Archivo[];
  fechaCreado: string;
  fechaModificado: string;
}

export interface TallerPropio extends Taller {
  workshop: { id: number; titulo: string; fecha: string };
}

/**
 * Caracteres mínimos de lo que se escribe a mano en un taller. Repiten los de
 * `@Length` en `backend/src/modulos/talleres/dto/crear-taller.dto.ts`: por
 * debajo la API rechazaría el guardado, así que el modo edición no deja
 * enviarlo. Si cambia uno, cambia el otro. El lugar es opcional: vacío, queda
 * «Por definir».
 */
export const MINIMOS_TALLER = {
  nomTalleristas: 2,
  titulo: 4,
  descripcion: 2,
} as const;

export const MAXIMO_CUPOS = 50;

/**
 * Por qué no sirve el cupo escrito, o `null` si sirve. Repite lo que exige la
 * API: un entero de 0 a `MAXIMO_CUPOS` (`@IsInt() @Min(0) @Max(50)` de
 * `maxCupos` en el DTO) y no menos que los ya inscritos (`TalleresService`).
 * Lo usan el resaltado del campo y el guardado centralizado, que no deja
 * guardar mientras no sirva.
 */
export function errorCupo(taller: Pick<Taller, 'maxCupos' | 'inscritos'>): string | null {
  const { maxCupos, inscritos } = taller;
  if (!Number.isInteger(maxCupos) || maxCupos < 0) return 'El cupo debe ser un número entero';
  if (maxCupos > MAXIMO_CUPOS) return `El cupo admite como mucho ${MAXIMO_CUPOS} personas`;
  if (maxCupos < inscritos) return `El cupo no puede ser menor que los ${inscritos} inscritos`;
  return null;
}

/**
 * Caracteres máximos: los de `@Length` en el mismo DTO. Aquí no se resalta
 * nada: el campo directamente no deja escribir más. De las etiquetas (los
 * temas), cuántas caben (`@ArrayMaxSize`, y desaparece «+ Tema») y los
 * caracteres de cada una (`@MaxLength` con `each`).
 */
export const MAXIMOS_TALLER = {
  nomTalleristas: 50,
  titulo: 60,
  descripcion: 300,
  lugar: 70,
  etiquetas: 5,
  etiqueta: 25,
  requisitos: 300,
} as const;
