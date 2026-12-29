import { applyDecorators } from '@nestjs/common';
import { IsDateString, Matches } from 'class-validator';

/**
 * Un año de cuatro cifras (1000–9999) al principio de una fecha ISO 8601.
 *
 * `@IsDateString` sola admite «0002-11-14T…», y el navegador deja pasar ese
 * año: su campo de fecha acepta años de hasta seis cifras y, mientras se
 * teclea «2026», pasa por los años 2, 20 y 202. Lo repite `ANIO_MINIMO` en
 * `frontend/src/app/core/utilidades/fechas.ts`: si cambia uno, cambia el otro.
 */
export const PATRON_ANIO = /^[1-9]\d{3}-/;

/** Fecha ISO 8601 con un año de cuatro cifras. */
export function EsFechaConAnio(): PropertyDecorator {
  return applyDecorators(
    IsDateString({}, { message: 'La fecha no es válida: debe ir en formato ISO 8601, como 2027-11-16T15:30:00-03:00' }),
    Matches(PATRON_ANIO, { message: 'La fecha debe tener un año de cuatro cifras' }),
  );
}
