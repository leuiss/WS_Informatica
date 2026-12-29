import { formatDate } from '@angular/common';

/**
 * Conversión entre las fechas ISO 8601 de la API y el valor de un
 * `<input type="datetime-local">`, que no lleva zona horaria.
 *
 * Cortar el ISO a mano (`iso.slice(0, 16)`) enseñaría la hora UTC y correría
 * el evento tres horas.
 */

export const ZONA_HORARIA = 'America/Santiago';

const dos = (n: number) => String(n).padStart(2, '0');

const PARTES_EN_CHILE = new Intl.DateTimeFormat('en-US', {
  timeZone: ZONA_HORARIA,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

interface Partes {
  anio: number;
  mes: number;
  dia: number;
  hora: number;
  minuto: number;
  segundo: number;
}

function partesEnChile(instante: Date): Partes {
  const partes = Object.fromEntries(
    PARTES_EN_CHILE.formatToParts(instante).map((parte) => [parte.type, Number(parte.value)]),
  );
  return {
    anio: partes['year'], mes: partes['month'], dia: partes['day'],
    hora: partes['hour'], minuto: partes['minute'], segundo: partes['second'],
  };
}

function comoUtc({ anio, mes, dia, hora, minuto, segundo }: Partes): number {
  const fecha = new Date(0);
  fecha.setUTCFullYear(anio, mes - 1, dia);
  fecha.setUTCHours(hora, minuto, segundo, 0);
  return fecha.getTime();
}

function minutosDeDiferencia(instante: Date): number {
  const sinMilisegundos = instante.getTime() - instante.getUTCMilliseconds();
  return Math.round((comoUtc(partesEnChile(instante)) - sinMilisegundos) / 60_000);
}

export function zonaDeChile(fecha: string | Date): string {
  const minutos = minutosDeDiferencia(new Date(fecha));
  const absolutos = Math.abs(minutos);
  return `${minutos < 0 ? '-' : '+'}${dos(Math.floor(absolutos / 60))}${dos(absolutos % 60)}`;
}

/**
 * Los años que valen: los de cuatro cifras. El `<input>` admite hasta seis y,
 * como da un valor completo con cada cifra tecleada, escribir «2026» pasa por
 * los años 2, 20 y 202; sin este tope, el año 2 llegaba a guardarse. Lo repite
 * `PATRON_ANIO` en `backend/src/common/validadores/fecha.ts`: si cambia uno,
 * cambia el otro.
 */
export const ANIO_MINIMO = 1000;

/** El `max` del `<input>`: con él, Chrome no deja escribir un año de más de cuatro cifras. */
export const MAXIMO_ENTRADA_FECHA_HORA = '9999-12-31T23:59';

/** ¿Fecha y hora completas, con un año de cuatro cifras? */
export function esEntradaFechaHoraValida(valor: string): boolean {
  const anio = /^(\d{4})-\d{2}-\d{2}T\d{2}:\d{2}/.exec(valor)?.[1];
  return anio !== undefined && Number(anio) >= ANIO_MINIMO;
}

/** ISO → `2026-11-17T15:30` en hora de Chile. Vacío si no hay fecha. */
export function aEntradaFechaHora(iso: string | null | undefined): string {
  if (!iso) return '';
  const f = partesEnChile(new Date(iso));
  // El año con sus ceros: el navegador toma «2-11-17T…» por inválido y deja el
  // campo en blanco, y así una fecha mal guardada no se podría ver ni corregir.
  return `${String(f.anio).padStart(4, '0')}-${dos(f.mes)}-${dos(f.dia)}T${dos(f.hora)}:${dos(f.minuto)}`;
}

/**
 * `2026-11-17T15:30` → ISO. Vacío si el campo quedó vacío. Solo recibe valores
 * que pasan `esEntradaFechaHoraValida`: con un año de seis cifras, `Date` no
 * sabe leerlo y `toISOString()` lanza un error.
 */
export function deEntradaFechaHora(valor: string): string {
  if (!valor) return '';
  const [fecha, hora] = valor.split('T');
  const [anio, mes, dia] = fecha.split('-').map(Number);
  const [horas, minutos] = hora.split(':').map(Number);
  const pared = comoUtc({ anio, mes, dia, hora: horas, minuto: minutos, segundo: 0 });
  const tanteo = pared - minutosDeDiferencia(new Date(pared)) * 60_000;
  return new Date(pared - minutosDeDiferencia(new Date(tanteo)) * 60_000).toISOString();
}

export function formatoEnChile(fecha: string | Date, formato: string, locale: string): string {
  return formatDate(fecha, formato, locale, zonaDeChile(fecha));
}

/** Hoy en Chile, como «2026-11-17»: con eso se compara el plazo de una tarea, que es un día sin hora. */
export function hoyEnChile(): string {
  const { anio, mes, dia } = partesEnChile(new Date());
  return `${anio}-${dos(mes)}-${dos(dia)}`;
}

/**
 * Un día sin hora («2026-10-15», el plazo de una tarea) escrito para leerlo.
 * Angular lee esas fechas como un día local, sin pasarlas por UTC: no se
 * corren al día anterior.
 */
export function textoDeDia(dia: string, formato: string, locale: string): string {
  return formatDate(dia, formato, locale);
}
