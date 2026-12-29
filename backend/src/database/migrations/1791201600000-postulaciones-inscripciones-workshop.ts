import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Apertura de postulaciones e inscripciones de cada edición
 * (`workshops.postulaciones` y `workshops.inscripciones`).
 *
 * `true` es abiertas y `false`, cerradas. Las dos nacen cerradas, también en
 * las ediciones que ya existían: abrirlas es una decisión de quien organiza.
 */
export class PostulacionesInscripcionesWorkshop1791201600000 implements MigrationInterface {
  name = 'PostulacionesInscripcionesWorkshop1791201600000';

  public async up(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "workshops" ADD "postulaciones" boolean NOT NULL DEFAULT false`);
    await consulta.query(`ALTER TABLE "workshops" ADD "inscripciones" boolean NOT NULL DEFAULT false`);
  }

  public async down(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "workshops" DROP COLUMN "inscripciones"`);
    await consulta.query(`ALTER TABLE "workshops" DROP COLUMN "postulaciones"`);
  }
}
