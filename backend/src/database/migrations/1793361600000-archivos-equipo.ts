import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Los archivos del espacio de trabajo de cada equipo de la organización
 * previa, en una tabla propia: en `archivos`, uno sin edición, taller ni
 * exposición pasaría por público.
 */
export class ArchivosEquipo1793361600000 implements MigrationInterface {
  name = 'ArchivosEquipo1793361600000';

  public async up(consulta: QueryRunner): Promise<void> {
    await consulta.query(`
      CREATE TABLE "archivos_equipo" (
        "id" SERIAL NOT NULL,
        "nombre" text NOT NULL,
        "extension" text NOT NULL,
        "tipo_mime" text NOT NULL,
        "peso_bytes" bigint NOT NULL,
        "path" text NOT NULL,
        "fecha_creado" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "fk_equipo" integer NOT NULL,
        "fk_subido_por" integer,
        CONSTRAINT "archivos_equipo_pkey" PRIMARY KEY ("id")
      )`);
    await consulta.query(`CREATE INDEX "idx_archivos_equipo_fk_equipo" ON "archivos_equipo" ("fk_equipo")`);
    await consulta.query(`CREATE INDEX "idx_archivos_equipo_fk_subido_por" ON "archivos_equipo" ("fk_subido_por")`);
    await consulta.query(
      `ALTER TABLE "archivos_equipo" ADD CONSTRAINT "fk_archivos_equipo_fk_equipo_equipos_id" ` +
        `FOREIGN KEY ("fk_equipo") REFERENCES "equipos"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await consulta.query(
      `ALTER TABLE "archivos_equipo" ADD CONSTRAINT "fk_archivos_equipo_fk_subido_por_usuarios_id" ` +
        `FOREIGN KEY ("fk_subido_por") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(consulta: QueryRunner): Promise<void> {
    await consulta.query(`DROP TABLE "archivos_equipo"`);
  }
}
