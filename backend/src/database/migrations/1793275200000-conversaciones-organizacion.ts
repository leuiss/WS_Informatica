import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Las conversaciones de la organización previa de cada edición: la global y
 * la de cada equipo, en una sola tabla (`fk_equipo` nulo en la global).
 */
export class ConversacionesOrganizacion1793275200000 implements MigrationInterface {
  name = 'ConversacionesOrganizacion1793275200000';

  public async up(consulta: QueryRunner): Promise<void> {
    await consulta.query(`
      CREATE TABLE "mensajes" (
        "id" SERIAL NOT NULL,
        "texto" text NOT NULL,
        "fecha_creado" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "fk_workshop" integer NOT NULL,
        "fk_equipo" integer,
        "fk_autor" integer,
        CONSTRAINT "chk_mensajes_texto" CHECK (char_length("texto") BETWEEN 1 AND 1000),
        CONSTRAINT "mensajes_pkey" PRIMARY KEY ("id")
      )`);
    await consulta.query(`CREATE INDEX "idx_mensajes_conversacion" ON "mensajes" ("fk_workshop", "fk_equipo", "id")`);
    await consulta.query(`CREATE INDEX "idx_mensajes_fk_equipo" ON "mensajes" ("fk_equipo")`);
    await consulta.query(`CREATE INDEX "idx_mensajes_fk_autor" ON "mensajes" ("fk_autor")`);
    await consulta.query(
      `ALTER TABLE "mensajes" ADD CONSTRAINT "fk_mensajes_fk_workshop_workshops_id" ` +
        `FOREIGN KEY ("fk_workshop") REFERENCES "workshops"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await consulta.query(
      `ALTER TABLE "mensajes" ADD CONSTRAINT "fk_mensajes_fk_equipo_equipos_id" ` +
        `FOREIGN KEY ("fk_equipo") REFERENCES "equipos"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await consulta.query(
      `ALTER TABLE "mensajes" ADD CONSTRAINT "fk_mensajes_fk_autor_usuarios_id" ` +
        `FOREIGN KEY ("fk_autor") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(consulta: QueryRunner): Promise<void> {
    await consulta.query(`DROP TABLE "mensajes"`);
  }
}
