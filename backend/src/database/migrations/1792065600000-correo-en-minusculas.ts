import { MigrationInterface, QueryRunner } from 'typeorm';

export class CorreoEnMinusculas1792065600000 implements MigrationInterface {
  name = 'CorreoEnMinusculas1792065600000';

  public async up(consulta: QueryRunner): Promise<void> {
    await consulta.query(`UPDATE "usuarios" SET "correo" = LOWER(BTRIM("correo")) WHERE "correo" <> LOWER(BTRIM("correo"))`);
    await consulta.query(
      `ALTER TABLE "usuarios" ADD CONSTRAINT "chk_usuarios_correo_minusculas" CHECK ("correo" = LOWER(BTRIM("correo")))`,
    );
  }

  public async down(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "usuarios" DROP CONSTRAINT "chk_usuarios_correo_minusculas"`);
  }
}
