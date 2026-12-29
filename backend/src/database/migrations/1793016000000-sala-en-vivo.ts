import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * La sala en vivo de cada exposición: mientras está abierta, el público envía
 * preguntas y da su estrella desde la página de la exposición. Todas las
 * exposiciones que ya existían quedan con la sala cerrada.
 */
export class SalaEnVivo1793016000000 implements MigrationInterface {
  name = 'SalaEnVivo1793016000000';

  public async up(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "exposiciones" ADD "sala_abierta" boolean NOT NULL DEFAULT false`);

    await consulta.query(`
      CREATE TABLE "preguntas" (
        "id" SERIAL NOT NULL,
        "texto" text NOT NULL,
        "nombre" text,
        "dispositivo" text NOT NULL,
        "estado" text NOT NULL DEFAULT 'visible',
        "fecha_creado" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "fk_exposicion" integer NOT NULL,
        CONSTRAINT "chk_preguntas_estado" CHECK ("estado" IN ('visible', 'oculta', 'respondida')),
        CONSTRAINT "chk_preguntas_nombre" CHECK (char_length("nombre") <= 35),
        CONSTRAINT "chk_preguntas_texto" CHECK (char_length("texto") BETWEEN 1 AND 200),
        CONSTRAINT "preguntas_pkey" PRIMARY KEY ("id")
      )`);
    await consulta.query(`CREATE INDEX "idx_preguntas_fk_exposicion" ON "preguntas" ("fk_exposicion")`);
    await consulta.query(
      `ALTER TABLE "preguntas" ADD CONSTRAINT "fk_preguntas_fk_exposicion_exposiciones_id" ` +
        `FOREIGN KEY ("fk_exposicion") REFERENCES "exposiciones"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );

    await consulta.query(`
      CREATE TABLE "estrellas" (
        "id" SERIAL NOT NULL,
        "dispositivo" text NOT NULL,
        "fecha_creado" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "fk_exposicion" integer NOT NULL,
        CONSTRAINT "estrellas_fk_exposicion_dispositivo_key" UNIQUE ("fk_exposicion", "dispositivo"),
        CONSTRAINT "estrellas_pkey" PRIMARY KEY ("id")
      )`);
    await consulta.query(
      `ALTER TABLE "estrellas" ADD CONSTRAINT "fk_estrellas_fk_exposicion_exposiciones_id" ` +
        `FOREIGN KEY ("fk_exposicion") REFERENCES "exposiciones"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(consulta: QueryRunner): Promise<void> {
    await consulta.query(`DROP TABLE "estrellas"`);
    await consulta.query(`DROP TABLE "preguntas"`);
    await consulta.query(`ALTER TABLE "exposiciones" DROP COLUMN "sala_abierta"`);
  }
}
