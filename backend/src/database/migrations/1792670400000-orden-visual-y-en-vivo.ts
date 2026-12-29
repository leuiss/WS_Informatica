import { MigrationInterface, QueryRunner } from 'typeorm';

export class OrdenVisualYEnVivo1792670400000 implements MigrationInterface {
  name = 'OrdenVisualYEnVivo1792670400000';

  public async up(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "workshops" ADD "orden_visual" int`);
    await consulta.query(`
      UPDATE "workshops" AS w SET "orden_visual" = n.numero
      FROM (SELECT "id", row_number() OVER (ORDER BY "fecha", "id") AS numero FROM "workshops") AS n
      WHERE w."id" = n."id"`);
    await consulta.query(`ALTER TABLE "workshops" ALTER COLUMN "orden_visual" SET NOT NULL`);
    await consulta.query(
      `ALTER TABLE "workshops" ADD CONSTRAINT "workshops_orden_visual_key" UNIQUE ("orden_visual")`,
    );
    await consulta.query(`ALTER TABLE "workshops" ADD "en_vivo" boolean NOT NULL DEFAULT false`);
  }

  public async down(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "workshops" DROP COLUMN "en_vivo"`);
    await consulta.query(`ALTER TABLE "workshops" DROP CONSTRAINT "workshops_orden_visual_key"`);
    await consulta.query(`ALTER TABLE "workshops" DROP COLUMN "orden_visual"`);
  }
}
