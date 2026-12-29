import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Orden de las fotos de cada galería. Las que ya existían se numeran por su
 * fecha de subida, de la más antigua (1) a la más nueva: como la de número más
 * alto se ve primero, la galería queda como se veía hasta ahora.
 */
export class OrdenDeGaleria1792843200000 implements MigrationInterface {
  name = 'OrdenDeGaleria1792843200000';

  public async up(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "archivos" ADD "orden_galeria" int`);
    await consulta.query(`
      UPDATE "archivos" AS a SET "orden_galeria" = n.numero
      FROM (
        SELECT "id", row_number() OVER (PARTITION BY "fk_workshop" ORDER BY "fecha_creado", "id") AS numero
        FROM "archivos" WHERE "en_galeria" = true
      ) AS n
      WHERE a."id" = n."id"`);
  }

  public async down(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "archivos" DROP COLUMN "orden_galeria"`);
  }
}
