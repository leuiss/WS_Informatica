import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * La organización previa de cada edición: sus equipos de trabajo y las tareas
 * de cada uno, con su plazo. Trae el rol «colaborador», el único que forma
 * parte de un equipo (`usuarios.fk_equipo`, uno solo a la vez); el organizador
 * los gestiona todos sin pertenecer a ninguno.
 *
 * No toca datos: ninguna cuenta cambia de rol y ninguna edición tiene equipos.
 */
export class OrganizacionPrevia1793102400000 implements MigrationInterface {
  name = 'OrganizacionPrevia1793102400000';

  public async up(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "usuarios" DROP CONSTRAINT "chk_usuarios_rol"`);
    await consulta.query(
      `ALTER TABLE "usuarios" ADD CONSTRAINT "chk_usuarios_rol" ` +
        `CHECK ("rol" IN ('expositor', 'tallerista', 'organizador', 'administrador', 'colaborador'))`,
    );

    await consulta.query(`
      CREATE TABLE "equipos" (
        "id" SERIAL NOT NULL,
        "nombre" text NOT NULL,
        "descripcion" text,
        "fecha_creado" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "fecha_modificado" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "fk_workshop" integer NOT NULL,
        CONSTRAINT "equipos_fk_workshop_nombre_key" UNIQUE ("fk_workshop", "nombre"),
        CONSTRAINT "chk_equipos_nombre" CHECK (char_length("nombre") BETWEEN 2 AND 40),
        CONSTRAINT "chk_equipos_descripcion" CHECK (char_length("descripcion") <= 300),
        CONSTRAINT "equipos_pkey" PRIMARY KEY ("id")
      )`);
    await consulta.query(
      `ALTER TABLE "equipos" ADD CONSTRAINT "fk_equipos_fk_workshop_workshops_id" ` +
        `FOREIGN KEY ("fk_workshop") REFERENCES "workshops"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );

    await consulta.query(`
      CREATE TABLE "tareas" (
        "id" SERIAL NOT NULL,
        "titulo" text NOT NULL,
        "descripcion" text,
        "estado" text NOT NULL DEFAULT 'pendiente',
        "plazo" date NOT NULL,
        "fecha_completada" TIMESTAMP WITH TIME ZONE,
        "fecha_creado" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "fecha_modificado" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "fk_equipo" integer NOT NULL,
        "fk_responsable" integer,
        CONSTRAINT "chk_tareas_estado" CHECK ("estado" IN ('pendiente', 'en-curso', 'completada')),
        CONSTRAINT "chk_tareas_titulo" CHECK (char_length("titulo") BETWEEN 2 AND 80),
        CONSTRAINT "chk_tareas_descripcion" CHECK (char_length("descripcion") <= 500),
        CONSTRAINT "chk_tareas_completada" CHECK (("estado" = 'completada') = ("fecha_completada" IS NOT NULL)),
        CONSTRAINT "tareas_pkey" PRIMARY KEY ("id")
      )`);
    await consulta.query(`CREATE INDEX "idx_tareas_fk_equipo" ON "tareas" ("fk_equipo")`);
    await consulta.query(`CREATE INDEX "idx_tareas_fk_responsable" ON "tareas" ("fk_responsable")`);
    await consulta.query(
      `ALTER TABLE "tareas" ADD CONSTRAINT "fk_tareas_fk_equipo_equipos_id" ` +
        `FOREIGN KEY ("fk_equipo") REFERENCES "equipos"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await consulta.query(
      `ALTER TABLE "tareas" ADD CONSTRAINT "fk_tareas_fk_responsable_usuarios_id" ` +
        `FOREIGN KEY ("fk_responsable") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );

    await consulta.query(`ALTER TABLE "usuarios" ADD "fk_equipo" integer`);
    await consulta.query(
      `ALTER TABLE "usuarios" ADD CONSTRAINT "chk_usuarios_equipo_colaborador" ` +
        `CHECK ("rol" = 'colaborador' OR "fk_equipo" IS NULL)`,
    );
    await consulta.query(`CREATE INDEX "idx_usuarios_fk_equipo" ON "usuarios" ("fk_equipo")`);
    await consulta.query(
      `ALTER TABLE "usuarios" ADD CONSTRAINT "fk_usuarios_fk_equipo_equipos_id" ` +
        `FOREIGN KEY ("fk_equipo") REFERENCES "equipos"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  /**
   * Falla mientras quede alguna cuenta de colaborador, a propósito: qué hacer
   * con ellas (borrarlas o darles otro rol) lo decide el administrador, no la
   * migración.
   */
  public async down(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "usuarios" DROP CONSTRAINT "fk_usuarios_fk_equipo_equipos_id"`);
    await consulta.query(`DROP INDEX "idx_usuarios_fk_equipo"`);
    await consulta.query(`ALTER TABLE "usuarios" DROP CONSTRAINT "chk_usuarios_equipo_colaborador"`);
    await consulta.query(`ALTER TABLE "usuarios" DROP COLUMN "fk_equipo"`);
    await consulta.query(`DROP TABLE "tareas"`);
    await consulta.query(`DROP TABLE "equipos"`);
    await consulta.query(`ALTER TABLE "usuarios" DROP CONSTRAINT "chk_usuarios_rol"`);
    await consulta.query(
      `ALTER TABLE "usuarios" ADD CONSTRAINT "chk_usuarios_rol" ` +
        `CHECK ("rol" IN ('expositor', 'tallerista', 'organizador', 'administrador'))`,
    );
  }
}
