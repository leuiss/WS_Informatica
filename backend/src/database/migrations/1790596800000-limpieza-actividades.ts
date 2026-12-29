import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Columnas que las pantallas ya no usan, y fechas sin zona horaria.
 *
 * · `descrip_corta` desaparece de exposiciones y talleres, pero su texto —el
 *   «pequeño contexto» y el resumen de las tarjetas— no se pierde: pasa a
 *   `descripcion`, que era la descripción larga, ya sin pantalla, y que ahora
 *   es la que se muestra.
 * · De las exposiciones salen también `fecha`, `lugar` e `imagen`, y de los
 *   talleres `imagen`: ninguna se enseñaba ni se editaba.
 * · El lugar de un taller puede quedar «Por definir» (nulo).
 * · Las fechas de talleres y workshops pasan a `timestamp`: la hora tal como
 *   se escribe en Valdivia. Las existentes se convierten a la hora de Chile, y
 *   el backend corre en esa zona (`TZ` en el Dockerfile) para leerlas igual.
 */
export class LimpiezaActividades1790596800000 implements MigrationInterface {
  name = 'LimpiezaActividades1790596800000';

  public async up(consulta: QueryRunner): Promise<void> {
    await consulta.query(`UPDATE "exposiciones" SET "descripcion" = "descrip_corta"`);
    await consulta.query(`ALTER TABLE "exposiciones" DROP COLUMN "descrip_corta"`);
    await consulta.query(`ALTER TABLE "exposiciones" DROP COLUMN "fecha"`);
    await consulta.query(`ALTER TABLE "exposiciones" DROP COLUMN "lugar"`);
    await consulta.query(`ALTER TABLE "exposiciones" DROP COLUMN "imagen"`);

    await consulta.query(`UPDATE "talleres" SET "descripcion" = "descrip_corta"`);
    await consulta.query(`ALTER TABLE "talleres" DROP COLUMN "descrip_corta"`);
    await consulta.query(`ALTER TABLE "talleres" DROP COLUMN "imagen"`);
    await consulta.query(`ALTER TABLE "talleres" ALTER COLUMN "lugar" DROP NOT NULL`);
    await consulta.query(
      `ALTER TABLE "talleres" ALTER COLUMN "fecha" TYPE timestamp USING "fecha" AT TIME ZONE 'America/Santiago'`,
    );

    await consulta.query(
      `ALTER TABLE "workshops" ALTER COLUMN "fecha" TYPE timestamp USING "fecha" AT TIME ZONE 'America/Santiago'`,
    );
  }

  /**
   * Devuelve la forma anterior. Lo que se borró no vuelve: `descrip_corta`
   * recupera el texto desde `descripcion`, y la descripción larga de antes,
   * la fecha, el lugar y la imagen de las exposiciones vuelven vacíos.
   */
  public async down(consulta: QueryRunner): Promise<void> {
    await consulta.query(
      `ALTER TABLE "workshops" ALTER COLUMN "fecha" TYPE timestamptz USING "fecha" AT TIME ZONE 'America/Santiago'`,
    );

    await consulta.query(
      `ALTER TABLE "talleres" ALTER COLUMN "fecha" TYPE timestamptz USING "fecha" AT TIME ZONE 'America/Santiago'`,
    );
    await consulta.query(`UPDATE "talleres" SET "lugar" = '' WHERE "lugar" IS NULL`);
    await consulta.query(`ALTER TABLE "talleres" ALTER COLUMN "lugar" SET NOT NULL`);
    await consulta.query(`ALTER TABLE "talleres" ADD "imagen" text`);
    await consulta.query(`ALTER TABLE "talleres" ADD "descrip_corta" text NOT NULL DEFAULT ''`);
    await consulta.query(`ALTER TABLE "talleres" ALTER COLUMN "descrip_corta" DROP DEFAULT`);
    await consulta.query(`UPDATE "talleres" SET "descrip_corta" = "descripcion", "descripcion" = ''`);

    await consulta.query(`ALTER TABLE "exposiciones" ADD "imagen" text`);
    await consulta.query(`ALTER TABLE "exposiciones" ADD "lugar" text NOT NULL DEFAULT ''`);
    await consulta.query(`ALTER TABLE "exposiciones" ALTER COLUMN "lugar" DROP DEFAULT`);
    await consulta.query(`ALTER TABLE "exposiciones" ADD "fecha" timestamptz`);
    await consulta.query(`ALTER TABLE "exposiciones" ADD "descrip_corta" text NOT NULL DEFAULT ''`);
    await consulta.query(`ALTER TABLE "exposiciones" ALTER COLUMN "descrip_corta" DROP DEFAULT`);
    await consulta.query(`UPDATE "exposiciones" SET "descrip_corta" = "descripcion", "descripcion" = ''`);
  }
}
