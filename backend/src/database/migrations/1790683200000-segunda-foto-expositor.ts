import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Segunda foto de expositor (`exposiciones.img_expositor_2`).
 *
 * Como en los talleres: una exposición puede darla una pareja, y su tarjeta
 * enseña entonces las dos fotos. Es solo visual: la cuenta con permisos sobre
 * la exposición —`fk_expositor`— sigue siendo una, y los dos nombres van juntos
 * en `nombre_expositor`. Admite nulo, como la primera foto.
 */
export class SegundaFotoExpositor1790683200000 implements MigrationInterface {
  name = 'SegundaFotoExpositor1790683200000';

  public async up(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "exposiciones" ADD "img_expositor_2" text`);
  }

  public async down(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "exposiciones" DROP COLUMN "img_expositor_2"`);
  }
}
