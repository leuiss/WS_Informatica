import { PATRON_RUTA_MEDIO } from '../../common/validadores/medio';

/**
 * Los logos del carrusel «Auspiciadores destacados» del inicio.
 *
 * Los de fábrica viven en el frontend (`AUSPICIADORES_DE_FABRICA`, con sus
 * archivos en `frontend/public/auspiciadores/`) y se agregan o quitan en el
 * código; la lista se repite aquí para contar el total del carrusel. Lo que se cambia desde el modo edición se guarda en una sola fila de
 * `contenidos`: qué logos de fábrica se quitaron y cuáles se subieron. No la
 * lista entera: así, un logo de fábrica agregado después en el código aparece
 * aunque la lista ya se hubiera editado.
 *
 * Lo repite `frontend/src/app/core/modelos/auspiciador.modelo.ts`: si cambia
 * uno, cambia el otro.
 */
export const CLAVE_AUSPICIADORES = 'inicio.auspiciadores';

/** Los únicos formatos de un logo del carrusel. */
export const EXTENSIONES_AUSPICIADOR = ['png', 'jpg', 'webp'];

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

export const MAXIMO_AUSPICIADORES = 12;

export function totalDeAuspiciadores(lista: ListaAuspiciadores): number {
  return AUSPICIADORES_DE_FABRICA.filter((ruta) => !lista.quitados.includes(ruta)).length + lista.subidos.length;
}

/** Caracteres del nombre de un logo subido (su texto alternativo). */
export const MAXIMO_NOMBRE_AUSPICIADOR = 100;

export interface AuspiciadorSubido {
  /** La ruta que devolvió `POST /medios`. */
  ruta: string;
  /** El nombre del archivo que se subió, sin la extensión: el `alt` del logo. */
  nombre: string;
}

export interface ListaAuspiciadores {
  /** Rutas de los logos de fábrica que ya no se enseñan (`/auspiciadores/…`). */
  quitados: string[];
  subidos: AuspiciadorSubido[];
}

const FORMATO = `\\.(${EXTENSIONES_AUSPICIADOR.join('|')})$`;
/** Solo identifica el archivo: el servidor no lo lee ni lo sirve. */
const PATRON_DE_FABRICA = new RegExp(`^/auspiciadores/[^/\\\\]+${FORMATO}`);
const PATRON_FORMATO = new RegExp(FORMATO);

const VACIA: ListaAuspiciadores = { quitados: [], subidos: [] };

/** La lista guardada, o vacía si no hay ninguna (o no se entiende). */
export function leerAuspiciadores(valor: string | null | undefined): ListaAuspiciadores {
  if (!valor) return VACIA;
  try {
    const lista = JSON.parse(valor) as ListaAuspiciadores;
    return Array.isArray(lista?.quitados) && Array.isArray(lista?.subidos) ? lista : VACIA;
  } catch {
    return VACIA;
  }
}

/**
 * Qué tiene de malo una lista que se quiere guardar, o `null` si sirve. La
 * ruta de un logo subido decide qué fichero se borra cuando se quita, y su
 * formato, si un `<img>` del inicio lo puede enseñar.
 */
export function errorDeAuspiciadores(valor: string, anterior: string | null = null): string | null {
  let lista: unknown;
  try {
    lista = JSON.parse(valor);
  } catch {
    return 'La lista de auspiciadores no es JSON';
  }

  const { quitados, subidos, ...sobrantes } = (lista ?? {}) as Partial<ListaAuspiciadores>;
  if (typeof lista !== 'object' || Array.isArray(lista) || !Array.isArray(quitados) ||
      !Array.isArray(subidos) || Object.keys(sobrantes).length) {
    return 'La lista de auspiciadores debe llevar «quitados» y «subidos», y nada más';
  }

  if (quitados.some((ruta) => typeof ruta !== 'string' || !PATRON_DE_FABRICA.test(ruta))) {
    return `Un logo de fábrica quitado debe ser «/auspiciadores/<archivo>» en ${EXTENSIONES_AUSPICIADOR.join(', ')}`;
  }

  const total = totalDeAuspiciadores({ quitados, subidos });
  if (total > MAXIMO_AUSPICIADORES && total > totalDeAuspiciadores(leerAuspiciadores(anterior))) {
    return `El carrusel admite como mucho ${MAXIMO_AUSPICIADORES} logos, contando los de fábrica que siguen`;
  }
  for (const subido of subidos as unknown[]) {
    const { ruta, nombre, ...otros } = (subido ?? {}) as Partial<AuspiciadorSubido>;
    if (typeof ruta !== 'string' || !PATRON_RUTA_MEDIO.test(ruta) || !PATRON_FORMATO.test(ruta)) {
      return `Un logo subido debe ser un medio de la plataforma en ${EXTENSIONES_AUSPICIADOR.join(', ')}`;
    }
    if (typeof nombre !== 'string' || !nombre.trim() || [...nombre].length > MAXIMO_NOMBRE_AUSPICIADOR ||
        Object.keys(otros).length) {
      return `Cada logo subido lleva su nombre, de 1 a ${MAXIMO_NOMBRE_AUSPICIADOR} caracteres`;
    }
  }
  if (new Set(subidos.map((s) => s.ruta)).size !== subidos.length) {
    return 'Un logo subido aparece dos veces en la lista de auspiciadores';
  }
  return null;
}
