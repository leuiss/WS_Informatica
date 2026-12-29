import { MigrationInterface, QueryRunner } from 'typeorm';

export class SinMaximoOrganizadores1792324800000 implements MigrationInterface {
  name = 'SinMaximoOrganizadores1792324800000';

  public async up(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "workshops" DROP COLUMN "max_organizadores"`);
  }

  public async down(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "workshops" ADD "max_organizadores" int NOT NULL DEFAULT 4`);
    await consulta.query(`ALTER TABLE "workshops" ALTER COLUMN "max_organizadores" DROP DEFAULT`);
  }
}
