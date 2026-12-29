/** Para buscar sin distinguir mayúsculas ni tildes: «munoz» encuentra a «Muñoz». */
export function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}
