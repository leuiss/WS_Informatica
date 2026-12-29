import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Enlace a la transmisión en vivo de cada edición (`workshops.enlace_ytb`).
 *
 * Es el destino del botón «Ver transmisión en vivo» de la página de la
 * edición. Admite nulo: mientras no haya transmisión, el botón se enseña
 * desactivado.
 */
export class EnlaceTransmision1790424000000 implements MigrationInterface {
  name = 'EnlaceTransmision1790424000000';

  public async up(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "workshops" ADD "enlace_ytb" text`);
  }

  public async down(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "workshops" DROP COLUMN "enlace_ytb"`);
  }
}
