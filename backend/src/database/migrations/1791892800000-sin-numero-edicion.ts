import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Las ediciones dejan de llevar número (`workshops.edicion`).
 *
 * Los listados las nombran «Workshop » + su nombre («Workshop Primavera 2025»)
 * y las ordenan por la fecha del evento, que daba el mismo orden que el
 * número. Al revertir, el número se recalcula por fecha: 1 para la más antigua.
 */
export class SinNumeroEdicion1791892800000 implements MigrationInterface {
  name = 'SinNumeroEdicion1791892800000';

  public async up(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "workshops" DROP COLUMN "edicion"`);
  }

  public async down(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "workshops" ADD "edicion" int`);
    await consulta.query(`
      UPDATE "workshops" AS w SET "edicion" = n.numero
      FROM (SELECT "id", row_number() OVER (ORDER BY "fecha", "id") AS numero FROM "workshops") AS n
      WHERE w."id" = n."id"
    `);
    await consulta.query(`ALTER TABLE "workshops" ALTER COLUMN "edicion" SET NOT NULL`);
  }
}
