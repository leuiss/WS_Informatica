const VIDA_URL_CSV = 60_000;

/**
 * Un campo de un CSV separado por «;», listo para abrirlo en Excel.
 *
 * Entre comillas si lleva el separador, comillas o un salto de línea: un
 * nombre con «;» partiría la fila. Y con un apóstrofo delante si empieza por
 * `=`, `+`, `-`, `@` o un tabulador: Excel lo tomaría por una fórmula, y quien
 * rellena el formulario público de inscripción podría colar una en el archivo
 * que abre el organizador.
 */
export function campoCsv(valor: string | number | null | undefined): string {
  let texto = String(valor ?? '');
  if (/^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
  return /[;"\n\r]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}

/**
 * Descarga un CSV armado en el navegador, sin volver a pedir nada a la API.
 * Con «;» de separador, que es el que espera Excel en español, y la marca de
 * UTF-8 delante para que lea bien las tildes.
 */
export function descargarCsv(
  archivo: string,
  cabecera: string[],
  filas: (string | number | null | undefined)[][],
): void {
  const lineas = [cabecera, ...filas].map((fila) => fila.map(campoCsv).join(';'));
  const blob = new Blob(['﻿' + lineas.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = archivo;
  document.body.append(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), VIDA_URL_CSV);
}
