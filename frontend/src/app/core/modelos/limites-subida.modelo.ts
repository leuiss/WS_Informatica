/**
 * Cuánto puede pesar un archivo subido desde la plataforma, según su tipo:
 * los documentos de un taller o una exposición, las fotos de la galería y los
 * medios de los recuadros. Los medios de fábrica (`public/inicio/`,
 * `public/logos/` y `public/auspiciadores/`) no se suben y no cuentan.
 *
 * Repite `LIMITES_SUBIDA` de `backend/src/common/limites-subida.ts`, que
 * rechaza lo que pase de ahí: si cambia uno, cambia el otro. Aquí sirve para
 * avisar al elegir el archivo, sin esperar a «Guardar cambios».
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

/** Fotos que caben en cada bloque de la galería: el evento principal y los talleres. */
export const MAXIMO_FOTOS_GALERIA = 50;

export type DestinoDeSubida = 'documento' | 'galeria' | 'imagen' | 'video';

/**
 * Extensiones que admite cada destino de una subida, sin el punto. Repiten las
 * de la API, que rechaza las demás al guardar, con lo anterior ya guardado: por
 * eso aquí no se dejan agregar. Si cambia una, cambia la otra.
 *
 * - `documento`: los de un taller o una exposición;
 *   `archivos.extensionesPermitidas` (`backend/src/config/configuracion.ts`).
 * - `galeria`: `EXTENSIONES_DE_IMAGEN` (`modulos/archivos/archivos.service.ts`).
 * - `imagen` y `video`: los recuadros de medio, según lo que muestran
 *   (`EXTENSIONES_MEDIO`, en `common/validadores/medio.ts`).
 */
export const EXTENSIONES_SUBIDA: Readonly<Record<DestinoDeSubida, readonly string[]>> = {
  documento: ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'txt', 'png', 'jpg', 'jpeg', 'ico', 'zip', 'mp4'],
  galeria: ['png', 'jpg', 'jpeg'],
  imagen: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'],
  video: ['mp4', 'webm'],
};

/**
 * La extensión de un archivo, en minúsculas y sin el punto, como la lee la API
 * (`extname` de Node): «.pdf» y «leeme» no tienen.
 */
export function extensionDe(nombre: string): string {
  const punto = nombre.lastIndexOf('.');
  return punto > 0 ? nombre.slice(punto + 1).toLowerCase() : '';
}

export function esTipoAdmitido(nombre: string, destino: DestinoDeSubida): boolean {
  return EXTENSIONES_SUBIDA[destino].includes(extensionDe(nombre));
}

/** «png, jpg o jpeg»: los tipos que admite un destino, para los avisos. */
export function textoDeTipos(destino: DestinoDeSubida): string {
  const extensiones = EXTENSIONES_SUBIDA[destino];
  return extensiones.length > 1
    ? `${extensiones.slice(0, -1).join(', ')} o ${extensiones[extensiones.length - 1]}`
    : extensiones.join('');
}

/** El aviso por los archivos que no son de un tipo admitido: «No se agregó «virus.exe»: solo se admiten…». */
export function avisoDeTipos(nombres: readonly string[], destino: DestinoDeSubida): string {
  const lista = nombres.map((nombre) => `«${nombre}»`).join(', ');
  return `${nombres.length === 1 ? 'No se agregó' : 'No se agregaron'} ${lista}: ` +
    `solo se admiten archivos ${textoDeTipos(destino)}`;
}

/**
 * El `accept` del selector de archivos: «.pdf,.doc,…». Solo filtra el diálogo,
 * que deja elegir otra cosa: quien decide es `esTipoAdmitido`.
 */
export function aceptarDe(destino: DestinoDeSubida): string {
  return EXTENSIONES_SUBIDA[destino].map((extension) => `.${extension}`).join(',');
}

/** El tipo de un archivo por la extensión de su nombre. */
export function tipoDeSubida(nombre: string): TipoDeSubida {
  const ext = extensionDe(nombre);
  if (['ico', 'svg'].includes(ext)) return 'logo';
  if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) return 'imagen';
  if (['mp4', 'webm'].includes(ext)) return 'video';
  if (ext === 'zip') return 'zip';
  return 'documento';
}

/**
 * «500 KB», «1.6 MB»: como se escribe un límite o lo que pesa un archivo. Lo
 * que no llega a 1 KB dice «1 KB», como el explorador de archivos: en MB, un
 * documento de 30 KB se veía como «0 MB».
 */
export function textoDePeso(bytes: number): string {
  const kb = Math.round(bytes / KB);
  if (kb < 1024) return `${bytes > 0 ? Math.max(kb, 1) : 0} KB`;
  return `${Number((bytes / MB).toFixed(1))} MB`;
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
