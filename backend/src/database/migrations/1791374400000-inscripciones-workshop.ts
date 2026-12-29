import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Inscripciones a cada edición del workshop (`inscripciones`): nombre y
 * apellido, género, edad y ocupación de quien se inscribe, sin cuenta.
 *
 * Una edición tiene muchas inscripciones (`fk_workshop`), que caen con ella,
 * como todo lo que le pertenece. `fecha_inscrito` la pone la base de datos.
 */
export class InscripcionesWorkshop1791374400000 implements MigrationInterface {
  name = 'InscripcionesWorkshop1791374400000';

  public async up(consulta: QueryRunner): Promise<void> {
    await consulta.query(`
      CREATE TABLE "inscripciones" (
        "id"              serial      NOT NULL,
        "nombre_apellido" text        NOT NULL,
        "genero"          text        NOT NULL,
        "edad"            int         NOT NULL,
        "ocupacion"       text        NOT NULL,
        "fecha_inscrito"  timestamptz NOT NULL DEFAULT now(),
        "fk_workshop"     int         NOT NULL,
        CONSTRAINT "inscripciones_pkey" PRIMARY KEY ("id")
      )
    `);
    await consulta.query(
      `ALTER TABLE "inscripciones" ADD CONSTRAINT "fk_inscripciones_fk_workshop_workshops_id" ` +
        `FOREIGN KEY ("fk_workshop") REFERENCES "workshops"("id") ` +
        `ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(consulta: QueryRunner): Promise<void> {
    // La clave foránea cae con la tabla.
    await consulta.query(`DROP TABLE "inscripciones"`);
  }
}
