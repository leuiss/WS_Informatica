import { environment } from '../../../environments/environment';

/**
 * Anchos de las versiones reducidas que sirve la API (`?ancho=`): la foto
 * redonda de un expositor o un tallerista, un recuadro y una portada a
 * pantalla completa. Repite `ANCHOS_MEDIO` de
 * `backend/src/common/validadores/medio.ts`, que rechaza cualquier otro: si
 * cambia uno, cambia el otro.
 */
export const ANCHOS_MEDIO = { foto: 240, recuadro: 960, portada: 1920 } as const;

export type AnchoMedio = (typeof ANCHOS_MEDIO)[keyof typeof ANCHOS_MEDIO];

/** Un medio subido que la API sabe reducir (`EXTENSIONES_REDUCIBLES`). */
const MEDIO_REDUCIBLE = /\/medios\/[^/?#]+\.(png|jpe?g|webp)$/;

/**
 * Dónde pedir un medio para enseñarlo a un ancho: si es un medio subido que se
 * puede reducir, su versión de ese ancho; si no —uno de fábrica, uno elegido y
 * aún sin subir (`blob:`), un SVG, un GIF o un video—, tal cual.
 */
export function urlReducida(url: string, ancho: AnchoMedio): string {
  return url.startsWith(`${environment.apiUrl}/medios/`) && MEDIO_REDUCIBLE.test(url)
    ? `${url}?ancho=${ancho}`
    : url;
}
