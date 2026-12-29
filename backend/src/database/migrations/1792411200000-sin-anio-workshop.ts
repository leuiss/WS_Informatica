import { MigrationInterface, QueryRunner } from 'typeorm';

export class SinAnioWorkshop1792411200000 implements MigrationInterface {
  name = 'SinAnioWorkshop1792411200000';

  public async up(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "workshops" DROP COLUMN "anio"`);
  }

  public async down(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "workshops" ADD "anio" int`);
    await consulta.query(`UPDATE "workshops" SET "anio" = EXTRACT(YEAR FROM "fecha")::int`);
    await consulta.query(`ALTER TABLE "workshops" ALTER COLUMN "anio" SET NOT NULL`);
  }
}
