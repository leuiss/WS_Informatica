import { BadRequestException, ExecutionContext, createParamDecorator } from '@nestjs/common';
import { createHash } from 'node:crypto';

/**
 * Cabecera con el identificador del navegador: un UUID al azar que el
 * frontend crea la primera vez y guarda (`core/utilidades/dispositivo.ts`).
 * Sin cuenta, es lo único que distingue a dos personas del público: con él se
 * cuenta el tope de preguntas y la estrella única. La red de la universidad
 * sale a internet con una sola IP, así que la dirección no sirve para esto.
 */
export const CABECERA_DISPOSITIVO = 'x-dispositivo';

const PATRON_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * La huella del navegador: el SHA-256 del identificador, que es lo que se
 * guarda. Nunca se guarda ni se devuelve el identificador tal cual.
 */
export function huellaDe(identificador: unknown): string | null {
  if (typeof identificador !== 'string' || !PATRON_UUID.test(identificador)) return null;
  return createHash('sha256').update(identificador.toLowerCase()).digest('hex');
}

/**
 * La huella del navegador que envía la petición. Con `opcional`, `null` si no
 * llega o no es válida (leer la sala); sin él, 400 (preguntar, dar la estrella).
 */
export const Dispositivo = createParamDecorator((opcional: boolean | undefined, contexto: ExecutionContext) => {
  const huella = huellaDe(contexto.switchToHttp().getRequest().headers?.[CABECERA_DISPOSITIVO]);
  if (huella || opcional) return huella;
  throw new BadRequestException(
    'No pudimos identificar tu navegador. Recarga la página y vuelve a intentarlo.',
  );
});
