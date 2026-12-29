/**
 * Los logos del carrusel «Auspiciadores destacados» del inicio.
 *
 * Los de fábrica son estos: sus archivos están en `frontend/public/auspiciadores/`,
 * y se agregan o quitan aquí, a mano. Lo que se cambia desde el modo edición
 * se guarda en `contenidos` (`inicio.auspiciadores`): qué logos de fábrica se
 * quitaron y cuáles se subieron, no la lista entera. Así, uno que se agregue
 * aquí aparece aunque la lista ya se hubiera editado.
 *
 * Las reglas las repite `backend/src/modulos/contenido/auspiciadores.ts`, que
 * rechaza lo que no las cumpla: si cambia uno, cambia el otro.
 */
export const AUSPICIADORES_DE_FABRICA: readonly string[] = [
  '/auspiciadores/9punto5.webp',
  '/auspiciadores/Aguas_Libres.webp',
  '/auspiciadores/Amoritano.webp',
  '/auspiciadores/Cerveza_Valdilluvia.webp',
  '/auspiciadores/Kunstmann.webp',
  '/auspiciadores/Radio_Uach.webp',
  '/auspiciadores/Telsur_gtd.webp',
  '/auspiciadores/Valkaline.webp',
  '/auspiciadores/Viralata_cerveceria.webp',
];

export const CLAVE_AUSPICIADORES = 'inicio.auspiciadores';

/** Los únicos formatos de un logo del carrusel, con el tipo que declara el navegador. */
export const FORMATOS_AUSPICIADOR: Readonly<Record<string, string>> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
};

/** Logos que admite el carrusel, como mucho: los de fábrica que siguen y los subidos. */
export const MAXIMO_AUSPICIADORES = 12;

/** Caracteres del nombre de un logo subido, que es su texto alternativo. */
export const MAXIMO_NOMBRE_AUSPICIADOR = 100;

export interface AuspiciadorSubido {
  /** La ruta que devolvió la subida (`/medios/<uuid>.<ext>`). */
  ruta: string;
  /** El nombre del archivo subido, sin la extensión: el `alt` del logo. */
  nombre: string;
}

/** Lo que guarda `inicio.auspiciadores`. */
export interface ListaAuspiciadores {
  /** Rutas de los logos de fábrica que ya no se enseñan. */
  quitados: string[];
  subidos: AuspiciadorSubido[];
}

const VACIA: ListaAuspiciadores = { quitados: [], subidos: [] };

/** La lista guardada, o vacía si no hay ninguna (o no se entiende). */
export function leerAuspiciadores(valor: string | null): ListaAuspiciadores {
  if (!valor) return VACIA;
  try {
    const lista = JSON.parse(valor) as ListaAuspiciadores;
    return Array.isArray(lista?.quitados) && Array.isArray(lista?.subidos) ? lista : VACIA;
  } catch {
    return VACIA;
  }
}

/**
 * El nombre de un logo a partir del de su archivo: `Cerveza_Valdilluvia.webp`
 * → «Cerveza Valdilluvia». Es lo que lee un lector de pantalla.
 */
export function nombreDeLogo(archivo: string): string {
  const base = archivo.slice(archivo.lastIndexOf('/') + 1).replace(/\.[^.]+$/, '');
  return [...base.replace(/[_-]+/g, ' ').trim()].slice(0, MAXIMO_NOMBRE_AUSPICIADOR).join('') || 'Auspiciador';
}
