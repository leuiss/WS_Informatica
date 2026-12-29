import { MigrationInterface, QueryRunner } from 'typeorm';

const NOMBRES = ['usuarios', 'postulaciones', 'inscripciones', 'talleres_inscrip'];

export class LimitesYOcupaciones1792497600000 implements MigrationInterface {
  name = 'LimitesYOcupaciones1792497600000';

  public async up(consulta: QueryRunner): Promise<void> {
    for (const tabla of NOMBRES) {
      await consulta.query(
        `UPDATE "${tabla}" SET "nombre_apellido" = RTRIM(LEFT(BTRIM("nombre_apellido"), 35)) WHERE char_length("nombre_apellido") > 35`,
      );
      await consulta.query(
        `ALTER TABLE "${tabla}" ADD CONSTRAINT "chk_${tabla}_nombre_apellido" CHECK (char_length("nombre_apellido") <= 35)`,
      );
    }

    await consulta.query(
      `UPDATE "workshops" SET "titulo" = RTRIM(LEFT(BTRIM("titulo"), 20)) WHERE char_length("titulo") > 20`,
    );
    await consulta.query(
      `ALTER TABLE "workshops" ADD CONSTRAINT "chk_workshops_titulo" CHECK (char_length("titulo") <= 20)`,
    );

    await consulta.query(
      `UPDATE "inscripciones" SET "edad" = LEAST(GREATEST("edad", 1), 99) WHERE "edad" NOT BETWEEN 1 AND 99`,
    );
    await consulta.query(
      `ALTER TABLE "inscripciones" ADD CONSTRAINT "chk_inscripciones_edad" CHECK ("edad" BETWEEN 1 AND 99)`,
    );

    for (const tabla of ['inscripciones', 'talleres_inscrip']) {
      await consulta.query(
        `UPDATE "${tabla}" SET "ocupacion" = 'estudiante-universitario' WHERE "ocupacion" = 'estudiante'`,
      );
    }

    await consulta.query(`ALTER TABLE "talleres_inscrip" ADD "cumple_requisitos" boolean`);
  }

  public async down(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "talleres_inscrip" DROP COLUMN "cumple_requisitos"`);

    for (const tabla of ['inscripciones', 'talleres_inscrip']) {
      await consulta.query(
        `UPDATE "${tabla}" SET "ocupacion" = 'estudiante' WHERE "ocupacion" IN ('estudiante-media', 'estudiante-universitario')`,
      );
    }

    await consulta.query(`ALTER TABLE "inscripciones" DROP CONSTRAINT "chk_inscripciones_edad"`);
    await consulta.query(`ALTER TABLE "workshops" DROP CONSTRAINT "chk_workshops_titulo"`);
    for (const tabla of NOMBRES) {
      await consulta.query(`ALTER TABLE "${tabla}" DROP CONSTRAINT "chk_${tabla}_nombre_apellido"`);
    }
  }
}
