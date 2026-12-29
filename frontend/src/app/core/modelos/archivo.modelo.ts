import { Persona } from './usuario.modelo';

/**
 * Los dos bloques de la galería de una edición, en el orden en que se ven: el
 * evento principal arriba y los talleres debajo. Repiten `BLOQUES_GALERIA` de
 * `backend/src/modulos/archivos/entidades/archivo.entidad.ts`: si cambia uno,
 * cambia el otro.
 */
export const BLOQUES_GALERIA = ['evento', 'talleres'] as const;
export type BloqueGaleria = (typeof BLOQUES_GALERIA)[number];

export const NOMBRES_BLOQUE_GALERIA: Readonly<Record<BloqueGaleria, string>> = {
  evento: 'Evento principal',
  talleres: 'Talleres',
};

/** El otro bloque: adonde lleva el botón que mueve una foto. */
export function otroBloque(bloque: BloqueGaleria): BloqueGaleria {
  return bloque === 'evento' ? 'talleres' : 'evento';
}

/**
 * Una fila de `archivos`: pieza del repositorio de una edición, foto de su
 * galería o adjunto de un taller o exposición.
 */
export interface Archivo {
  id: number;
  /** Nombre original, sin extensión. */
  nombre: string;
  extension: string;
  tipoMime: string;
  pesoBytes: number;
  nroDescargas: number;
  fechaCreado: string;
  fkWorkshop: number | null;
  fkTaller: number | null;
  fkExposicion: number | null;
  /**
   * Foto de la galería de la edición, no pieza de su repositorio. `null` en
   * todo lo subido antes de que la galería existiera, y significa lo mismo
   * que `false`.
   */
  enGaleria: boolean | null;
  /** Bloque de la galería en que se ve la foto. Nulo fuera de la galería. */
  bloqueGaleria: BloqueGaleria | null;
  /** Lugar en su bloque de la galería: el más alto se ve primero. Nulo fuera de la galería. */
  ordenGaleria: number | null;
  fkSubidoPor: number | null;
  /** `null` si quien lo subió ya no está en la plataforma. */
  subidoPor: Persona | null;
}

/**
 * De dónde sale un archivo del repositorio: los documentos llegan como adjuntos
 * de un taller o una exposición, así que se enseña de qué edición vienen, de
 * cuál de los dos módulos y a nombre de quién.
 */
export interface OrigenArchivo {
  edicion: { id: number; titulo: string; fecha: string; ordenVisual: number } | null;
  tipo: 'taller' | 'exposicion' | null;
  titulo: string | null;
  persona: string | null;
  /** Cuenta asignada a esa actividad: es a quien se le enseña la papelera. */
  asignadoId: number | null;
}

/** Lo que devuelve `GET /api/repositorio`: el archivo y su procedencia. */
export interface ArchivoRepositorio extends Archivo {
  origen: OrigenArchivo;
}

/**
 * Con qué se compara si dos documentos de un taller o una exposición se
 * llaman igual: el nombre completo («test.jpg»), sin distinguir mayúsculas y
 * con las tildes escritas siempre igual. Repite `claveDeNombre` de la API
 * (`archivos.service.ts`), que rechaza el repetido: al cambiar una, cambia la
 * otra.
 */
export function claveDeNombre(nombreCompleto: string): string {
  return nombreCompleto.normalize('NFC').toLowerCase();
}
