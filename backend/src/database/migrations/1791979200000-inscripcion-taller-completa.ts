import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * La inscripción a un taller pasa de guardar solo el correo a guardar quién
 * se inscribe: nombre y apellido, género, edad (1 a 99), ocupación, correo,
 * WhatsApp opcional y la fecha (`fecha_creado` pasa a `fecha_inscrito`).
 *
 * La tabla se rehace en vez de alterarse: las inscripciones que había solo
 * tenían correo y eran de prueba, y así las columnas quedan en su orden. Se
 * conservan sus restricciones: un correo por taller, y borrar el taller
 * arrastra sus inscripciones. Revertir vuelve a la tabla de solo correo, vacía.
 */
export class InscripcionTallerCompleta1791979200000 implements MigrationInterface {
  name = 'InscripcionTallerCompleta1791979200000';

  public async up(consulta: QueryRunner): Promise<void> {
    await consulta.query(`DROP TABLE "talleres_inscrip"`);
    await consulta.query(`
      CREATE TABLE "talleres_inscrip" (
        "id"              serial      NOT NULL,
        "nombre_apellido" text        NOT NULL,
        "genero"          text        NOT NULL,
        "edad"            int         NOT NULL,
        "ocupacion"       text        NOT NULL,
        "correo"          text        NOT NULL,
        "whatsapp"        text,
        "fecha_inscrito"  timestamptz NOT NULL DEFAULT now(),
        "fk_taller"       int         NOT NULL,
        CONSTRAINT "talleres_inscrip_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "talleres_inscrip_correo_fk_taller_key" UNIQUE ("correo", "fk_taller"),
        CONSTRAINT "chk_talleres_inscrip_edad" CHECK ("edad" BETWEEN 1 AND 99),
        CONSTRAINT "fk_talleres_inscrip_fk_taller_talleres_id" FOREIGN KEY ("fk_taller")
          REFERENCES "talleres"("id") ON DELETE CASCADE
      )
    `);
  }

  public async down(consulta: QueryRunner): Promise<void> {
    await consulta.query(`DROP TABLE "talleres_inscrip"`);
    await consulta.query(`
      CREATE TABLE "talleres_inscrip" (
        "id"           serial      NOT NULL,
        "correo"       text        NOT NULL,
        "fecha_creado" timestamptz NOT NULL DEFAULT now(),
        "fk_taller"    int         NOT NULL,
        CONSTRAINT "talleres_inscrip_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "talleres_inscrip_correo_fk_taller_key" UNIQUE ("correo", "fk_taller"),
        CONSTRAINT "fk_talleres_inscrip_fk_taller_talleres_id" FOREIGN KEY ("fk_taller")
          REFERENCES "talleres"("id") ON DELETE CASCADE
      )
    `);
  }
}
