/**
 * Identificador de este navegador para la sala en vivo: un UUID al azar que se
 * crea la primera vez y se guarda. Sin cuenta, es lo que distingue a una
 * persona de otra para el tope de preguntas y la estrella única. La API solo
 * guarda su huella (SHA-256), nunca el identificador.
 *
 * Si el navegador no deja guardar nada (ventana privada estricta), se usa uno
 * en memoria: vale mientras la página siga abierta.
 */
export const CABECERA_DISPOSITIVO = 'X-Dispositivo';

const CLAVE = 'workshop.dispositivo';
const PATRON_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let enMemoria: string | null = null;

function nuevo(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // `randomUUID` exige HTTPS o localhost; por si acaso, el mismo formato a mano.
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function identificadorDelNavegador(): string {
  try {
    const guardado = localStorage.getItem(CLAVE);
    if (guardado && PATRON_UUID.test(guardado)) return guardado;
    const creado = nuevo();
    localStorage.setItem(CLAVE, creado);
    return creado;
  } catch {
    enMemoria ??= nuevo();
    return enMemoria;
  }
}
