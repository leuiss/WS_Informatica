import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Marca las fotos de la galería (`archivos.en_galeria`).
 *
 * La galería de una edición guarda sus fotos en `archivos`, igual que el
 * repositorio: comparten subida, borrado y servidor de ficheros. Lo que las
 * distingue es esta columna, que permite que el repositorio las excluya y no
 * quede sepultado bajo cientos de fotos.
 *
 * Admite nulo a propósito: las filas que ya existen no son fotos de galería, y
 * `NULL` significa lo mismo que `false`. Por eso las consultas preguntan
 * `en_galeria IS NOT TRUE` en lugar de `= false`.
 */
export class FotosDeGaleria1789905600000 implements MigrationInterface {
  name = 'FotosDeGaleria1789905600000';

  public async up(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "archivos" ADD "en_galeria" boolean`);
  }

  public async down(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "archivos" DROP COLUMN "en_galeria"`);
  }
}
