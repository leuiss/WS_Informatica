import { MigrationInterface, QueryRunner } from 'typeorm';

const TABLAS = ['usuarios', 'postulaciones'];

export class NombreApellido1792152000000 implements MigrationInterface {
  name = 'NombreApellido1792152000000';

  public async up(consulta: QueryRunner): Promise<void> {
    for (const tabla of TABLAS) {
      await consulta.query(`ALTER TABLE "${tabla}" ADD "nombre_apellido" text`);
      await consulta.query(
        `UPDATE "${tabla}" SET "nombre_apellido" = BTRIM(BTRIM("nombres") || ' ' || BTRIM("apellidos"))`,
      );
      await consulta.query(`ALTER TABLE "${tabla}" ALTER COLUMN "nombre_apellido" SET NOT NULL`);
      await consulta.query(`ALTER TABLE "${tabla}" DROP COLUMN "nombres"`);
      await consulta.query(`ALTER TABLE "${tabla}" DROP COLUMN "apellidos"`);
    }
  }

  public async down(consulta: QueryRunner): Promise<void> {
    for (const tabla of TABLAS) {
      await consulta.query(`ALTER TABLE "${tabla}" ADD "nombres" text`);
      await consulta.query(`ALTER TABLE "${tabla}" ADD "apellidos" text`);
      await consulta.query(`
        UPDATE "${tabla}" SET
          "nombres"   = SPLIT_PART("nombre_apellido", ' ', 1),
          "apellidos" = BTRIM(SUBSTRING("nombre_apellido" FROM CHAR_LENGTH(SPLIT_PART("nombre_apellido", ' ', 1)) + 1))
      `);
      await consulta.query(`ALTER TABLE "${tabla}" ALTER COLUMN "nombres" SET NOT NULL`);
      await consulta.query(`ALTER TABLE "${tabla}" ALTER COLUMN "apellidos" SET NOT NULL`);
      await consulta.query(`ALTER TABLE "${tabla}" DROP COLUMN "nombre_apellido"`);
    }
  }
}
