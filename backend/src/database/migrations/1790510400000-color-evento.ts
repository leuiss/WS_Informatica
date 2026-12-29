import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Color de cada evento del cronograma (`cronogramas.color`).
 *
 * Tiñe el borde de la tarjeta y el recuadro de la hora: `azul`, el de
 * siempre, o `rojo`, para darle importancia a un evento. Los eventos que ya
 * existían quedan en azul, como se veían hasta ahora.
 */
export class ColorEvento1790510400000 implements MigrationInterface {
  name = 'ColorEvento1790510400000';

  public async up(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "cronogramas" ADD "color" text NOT NULL DEFAULT 'azul'`);
    await consulta.query(
      `ALTER TABLE "cronogramas" ADD CONSTRAINT "chk_cronogramas_color" CHECK ("color" IN ('azul', 'rojo'))`,
    );
  }

  public async down(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "cronogramas" DROP CONSTRAINT "chk_cronogramas_color"`);
    await consulta.query(`ALTER TABLE "cronogramas" DROP COLUMN "color"`);
  }
}
