import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Los hitos globales de la organización previa de cada edición: plazos comunes
 * a todos sus equipos, a los que cada tarea puede apuntar (`tareas.fk_hito`).
 *
 * No toca datos: ninguna tarea apunta todavía a un hito.
 */
export class HitosOrganizacion1793188800000 implements MigrationInterface {
  name = 'HitosOrganizacion1793188800000';

  public async up(consulta: QueryRunner): Promise<void> {
    await consulta.query(`
      CREATE TABLE "hitos" (
        "id" SERIAL NOT NULL,
        "titulo" text NOT NULL,
        "descripcion" text,
        "fecha" date NOT NULL,
        "fecha_creado" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "fecha_modificado" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "fk_workshop" integer NOT NULL,
        CONSTRAINT "chk_hitos_titulo" CHECK (char_length("titulo") BETWEEN 2 AND 60),
        CONSTRAINT "chk_hitos_descripcion" CHECK (char_length("descripcion") <= 200),
        CONSTRAINT "hitos_pkey" PRIMARY KEY ("id")
      )`);
    await consulta.query(`CREATE INDEX "idx_hitos_fk_workshop" ON "hitos" ("fk_workshop")`);
    await consulta.query(
      `ALTER TABLE "hitos" ADD CONSTRAINT "fk_hitos_fk_workshop_workshops_id" ` +
        `FOREIGN KEY ("fk_workshop") REFERENCES "workshops"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );

    await consulta.query(`ALTER TABLE "tareas" ADD "fk_hito" integer`);
    await consulta.query(`CREATE INDEX "idx_tareas_fk_hito" ON "tareas" ("fk_hito")`);
    await consulta.query(
      `ALTER TABLE "tareas" ADD CONSTRAINT "fk_tareas_fk_hito_hitos_id" ` +
        `FOREIGN KEY ("fk_hito") REFERENCES "hitos"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "tareas" DROP CONSTRAINT "fk_tareas_fk_hito_hitos_id"`);
    await consulta.query(`DROP INDEX "idx_tareas_fk_hito"`);
    await consulta.query(`ALTER TABLE "tareas" DROP COLUMN "fk_hito"`);
    await consulta.query(`DROP TABLE "hitos"`);
  }
}
