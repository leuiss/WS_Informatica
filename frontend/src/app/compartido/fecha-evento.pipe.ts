import { LOCALE_ID, Pipe, PipeTransform, inject } from '@angular/core';
import { formatoEnChile } from '../core/utilidades/fechas';

/**
 * Fecha de un evento, taller o exposición, lista para leer.
 *
 * Sin fecha devuelve «Por definir»: en la base de datos una fecha vacía
 * significa exactamente eso, y así ninguna pantalla tiene que recordarlo.
 *
 *   larga → «17 de noviembre de 2026, 15:30»
 *   fecha → «17 de noviembre de 2026»
 *   anio  → «2026»
 */
const FORMATOS = {
  larga: "d 'de' MMMM 'de' y, HH:mm",
  fecha: "d 'de' MMMM 'de' y",
  anio: 'y',
} as const;

@Pipe({ name: 'fechaEvento' })
export class FechaEventoPipe implements PipeTransform {
  private readonly locale = inject(LOCALE_ID);

  transform(iso: string | null | undefined, formato: keyof typeof FORMATOS = 'larga'): string {
    if (!iso) return 'Por definir';
    return formatoEnChile(iso, FORMATOS[formato], this.locale);
  }
}
