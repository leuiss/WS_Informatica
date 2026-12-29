/**
 * Cuánto puede pesar un archivo subido desde la plataforma, según su tipo.
 * Vale para los documentos y las fotos de la galería (`archivos`) y para los
 * medios de los recuadros (`medios`). Los medios de fábrica de
 * `frontend/public/inicio/`, `frontend/public/logos/` y
 * `frontend/public/auspiciadores/` no pasan por aquí: no se suben.
 *
 * Lo repite `frontend/src/app/core/modelos/limites-subida.modelo.ts`, que
 * avisa antes de subir: si cambia uno, cambia el otro.
 */
const KB = 1024;
const MB = 1024 * KB;

export const LIMITES_SUBIDA = {
  /** Logos e iconos; también la imagen de los dos recuadros de logos, sea cual sea su formato. */
  logo: 500 * KB,
  imagen: 1.6 * MB,
  video: 20 * MB,
  zip: 30 * MB,
  /** Cualquier otro documento: pdf, docx, xlsx, pptx… */
  documento: 15 * MB,
} as const;

export type TipoDeSubida = keyof typeof LIMITES_SUBIDA;

export const MAXIMO_DOCUMENTOS_ACTIVIDAD = 5;

/** Fotos que caben en cada bloque de la galería de una edición: el evento principal y los talleres. */
export const MAXIMO_FOTOS_GALERIA = 50;

/** El mayor de todos: lo que deja pasar Multer antes de mirar el tipo. */
export const LIMITE_SUBIDA_MAYOR = Math.max(...Object.values(LIMITES_SUBIDA));

/** El tipo de un archivo por su extensión (sin el punto). */
export function tipoDeSubida(extension: string): TipoDeSubida {
  const ext = extension.toLowerCase();
  if (['ico', 'svg'].includes(ext)) return 'logo';
  if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) return 'imagen';
  if (['mp4', 'webm'].includes(ext)) return 'video';
  if (ext === 'zip') return 'zip';
  return 'documento';
}

/** «500 KB», «1.6 MB»: como se escribe el límite en los avisos. */
export function textoDePeso(bytes: number): string {
  return bytes < MB
    ? `${Math.round(bytes / KB)} KB`
    : `${Number((bytes / MB).toFixed(1))} MB`;
}

/**
 * El peso de un archivo que se pasó, redondeado hacia arriba y con un decimal
 * más que el límite: si no, uno de 1,62 MB «pesaría 1.6 MB» con un máximo de 1.6 MB.
 */
function textoDeExceso(bytes: number): string {
  return bytes < MB
    ? `${Math.ceil(bytes / KB)} KB`
    : `${Math.ceil((bytes / MB) * 100) / 100} MB`;
}

/** El aviso cuando un archivo pasa de su límite, o `null` si cabe. */
export function excesoDePeso(nombre: string, bytes: number, limite: number): string | null {
  return bytes > limite
    ? `«${nombre}» pesa ${textoDeExceso(bytes)} y el máximo para ese tipo de archivo es ${textoDePeso(limite)}`
    : null;
}
