import { applyDecorators } from '@nestjs/common';
import { IsOptional, IsString, Matches } from 'class-validator';

/**
 * Formatos que puede mostrar un recuadro `<img>` o `<video>`. Los repite
 * `EXTENSIONES_SUBIDA` del frontend (`imagen` y `video`, en
 * `core/modelos/limites-subida.modelo.ts`): si cambia uno, cambia el otro.
 */
export const EXTENSIONES_MEDIO = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'mp4', 'webm'];

/**
 * Anchos de las versiones reducidas que sirve la API (`GET /medios/:nombre?ancho=`):
 * la foto redonda de un expositor o un tallerista, un recuadro y una portada a
 * pantalla completa. Solo estos, para que nadie llene el disco pidiendo otros.
 * Los repite `ANCHOS_MEDIO` del frontend (`core/utilidades/medio-reducido.ts`):
 * si cambia uno, cambia el otro.
 */
export const ANCHOS_MEDIO = [240, 960, 1920] as const;

/** Los que se reducen. Un SVG no lo necesita, un GIF perdería su animación y un video no es una imagen. */
export const EXTENSIONES_REDUCIBLES = ['png', 'jpg', 'jpeg', 'webp'];

/**
 * Nombre con el que se guarda cada medio: un UUID y su extensión, nada más.
 * Es lo que impide pedir `../../.env` como medio.
 */
const NOMBRE_MEDIO =
  `[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(${EXTENSIONES_MEDIO.join('|')})`;

export const PATRON_NOMBRE_MEDIO = new RegExp(`^${NOMBRE_MEDIO}$`);

/** La referencia que guarda quien usa un medio: la ruta que devolvió la subida. */
export const PATRON_RUTA_MEDIO = new RegExp(`^/medios/${NOMBRE_MEDIO}$`);

/**
 * Una portada o una foto: la ruta de un medio subido (`/medios/<uuid>.<ext>`),
 * o `null` para quitarla. Cualquier otra cosa se rechaza: la referencia decide
 * qué fichero borra el servidor cuando se sustituye, y no puede apuntar fuera
 * de los medios subidos.
 */
export function EsRutaDeMedio(): PropertyDecorator {
  return applyDecorators(
    IsOptional(),
    IsString({ message: 'La imagen debe ser un medio subido a la plataforma' }),
    Matches(PATRON_RUTA_MEDIO, { message: 'La imagen debe ser un medio subido a la plataforma' }),
  );
}
