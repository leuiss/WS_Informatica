import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Segunda foto de tallerista (`talleres.img_tallerista_2`).
 *
 * Un taller puede dictarlo una pareja, y su tarjeta enseña entonces las dos
 * fotos. Es solo visual: el encargado —la cuenta de `fk_tallerista`, que es la
 * que tiene permisos sobre el taller— sigue siendo uno, y los dos nombres van
 * juntos en `nombre_tallerista`. Admite nulo, como la primera foto.
 */
export class SegundaFotoTallerista1790337600000 implements MigrationInterface {
  name = 'SegundaFotoTallerista1790337600000';

  public async up(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "talleres" ADD "img_tallerista_2" text`);
  }

  public async down(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "talleres" DROP COLUMN "img_tallerista_2"`);
  }
}
