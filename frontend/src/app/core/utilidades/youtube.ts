/**
 * Un enlace de YouTube: `http(s)://`, el dominio (`youtube.com`, con `www.` o
 * `m.`, o el corto `youtu.be`) y algo detrás —un video, un directo, un canal—,
 * porque la portada de YouTube sola no lleva a ninguna transmisión.
 *
 * Repite `PATRON_YOUTUBE` de
 * `backend/src/modulos/workshops/dto/crear-workshop.dto.ts`, que es quien lo
 * hace cumplir: al cambiar uno hay que cambiar el otro.
 */
const PATRON_YOUTUBE = /^https?:\/\/((www|m)\.)?(youtube\.com|youtu\.be)\/\S+$/i;

export const MAXIMO_ENLACE_YOUTUBE = 100;

export function esEnlaceYoutube(enlace: string | null | undefined): enlace is string {
  return !!enlace && PATRON_YOUTUBE.test(enlace);
}

const PARAMETROS_DE_TIEMPO = ['t', 'start', 'time_continue'];

export function sinMarcaDeTiempo(enlace: string): string {
  let url: URL;
  try {
    url = new URL(enlace);
  } catch {
    return enlace;
  }
  const conParametro = PARAMETROS_DE_TIEMPO.filter((parametro) => url.searchParams.has(parametro));
  const conAncla = /^#t=/i.test(url.hash);
  if (!conParametro.length && !conAncla) return enlace;
  for (const parametro of conParametro) url.searchParams.delete(parametro);
  if (conAncla) url.hash = '';
  return url.toString();
}

/**
 * Por qué no sirve un enlace, para enseñarlo en el campo del modo edición.
 * Vacío no es un error: el enlace es opcional, y sin él el botón de la
 * transmisión queda desactivado.
 */
export function errorEnlaceYoutube(enlace: string | null | undefined): string | null {
  if (enlace && enlace.length > MAXIMO_ENLACE_YOUTUBE) {
    return `El enlace admite como mucho ${MAXIMO_ENLACE_YOUTUBE} caracteres`;
  }
  if (!enlace || esEnlaceYoutube(enlace)) return null;
  return 'Debe ser un enlace de YouTube: https://www.youtube.com/… o https://youtu.be/…';
}
