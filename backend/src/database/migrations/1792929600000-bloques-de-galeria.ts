import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * La galería de cada edición se divide en dos bloques: «Evento principal» y
 * «Talleres». Las fotos que ya existían pasan al del evento principal, con el
 * mismo orden: así la galería se sigue viendo como hasta ahora, y después se
 * mueven a «Talleres» las que correspondan.
 */
export class BloquesDeGaleria1792929600000 implements MigrationInterface {
  name = 'BloquesDeGaleria1792929600000';

  public async up(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "archivos" ADD "bloque_galeria" text`);
    await consulta.query(`UPDATE "archivos" SET "bloque_galeria" = 'evento' WHERE "en_galeria" IS TRUE`);
    await consulta.query(
      `ALTER TABLE "archivos" ADD CONSTRAINT "chk_archivos_bloque_galeria" CHECK (` +
        `("en_galeria" IS TRUE AND "bloque_galeria" IN ('evento', 'talleres')) OR ` +
        `("en_galeria" IS NOT TRUE AND "bloque_galeria" IS NULL))`,
    );
  }

  public async down(consulta: QueryRunner): Promise<void> {
    // Al volver a una sola galería, cada bloque conserva su numeración: las
    // fotos de los dos quedan intercaladas, pero ninguna se pierde.
    await consulta.query(`ALTER TABLE "archivos" DROP CONSTRAINT "chk_archivos_bloque_galeria"`);
    await consulta.query(`ALTER TABLE "archivos" DROP COLUMN "bloque_galeria"`);
  }
}
