import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Año de cada workshop (`workshops.anio`), obligatorio.
 *
 * El menú deja de anunciar la edición por su nombre y pasa a decir
 * «Workshop <año>». Las ediciones que ya existen toman el año de su fecha,
 * leída en la hora de Chile: un evento del 31 de diciembre a las 22:00 sería
 * 1 de enero en UTC y quedaría en el año siguiente.
 */
export class AnioWorkshop1789732800000 implements MigrationInterface {
  name = 'AnioWorkshop1789732800000';

  public async up(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "workshops" ADD "anio" int`);
    await consulta.query(
      `UPDATE "workshops" SET "anio" = EXTRACT(YEAR FROM "fecha" AT TIME ZONE 'America/Santiago')::int`,
    );
    await consulta.query(`ALTER TABLE "workshops" ALTER COLUMN "anio" SET NOT NULL`);
  }

  public async down(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "workshops" DROP COLUMN "anio"`);
  }
}
