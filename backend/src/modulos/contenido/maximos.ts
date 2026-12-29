/**
 * Caracteres que admite como mucho cada texto editable del inicio. Los repite
 * `MAXIMOS_CONTENIDO` de `frontend/src/app/core/modelos/contenido.modelo.ts`,
 * que no deja escribir más: si cambia uno, cambia el otro. Lo que no está aquí
 * no tiene límite.
 */
export const MAXIMOS_CONTENIDO: Readonly<Record<string, number>> = {
  'inicio.charlas.titulo': 35,
  'inicio.talleres.titulo': 35,
  'inicio.que-es.p2': 200,
  'inicio.razon.1.titulo': 30,
  'inicio.razon.2.titulo': 30,
  'inicio.razon.3.titulo': 30,
  'inicio.razon.1.texto': 100,
  'inicio.razon.2.texto': 100,
  'inicio.razon.3.texto': 100,
  'inicio.historia': 360,
  'inicio.cifra.1.valor': 4,
  'inicio.cifra.2.valor': 4,
  'inicio.cifra.3.valor': 4,
};

/**
 * Caracteres de un texto como los cuenta quien lo escribe: «📚» es uno, no los
 * dos de `length`. El frontend cuenta igual (`largoDeTexto`).
 */
export function largoDeTexto(texto: string): number {
  return [...texto].length;
}
