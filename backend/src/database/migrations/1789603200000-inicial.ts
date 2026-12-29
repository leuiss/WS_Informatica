import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Esquema inicial de la plataforma.
 *
 * Transcribe el script de diseño de la base de datos con las decisiones que
 * se tomaron al revisarlo:
 *  · `talleres_inscrip` declaraba su unicidad dentro de un CHECK, que no es
 *    SQL válido: aquí es una restricción UNIQUE.
 *  · `descript_corta` era una errata de `descrip_corta`.
 *  · Las fechas de talleres y exposiciones admiten nulo («Por definir»).
 *  · `talleres.requisitos` es un párrafo libre; `postulaciones.modalidad`,
 *    texto; `workshops` suma `imagen` (portada) y pierde `subtitulo`.
 *  · Se añaden `archivos.fk_subido_por`, `talleres_inscrip.fecha_creado` y
 *    `postulaciones.fk_workshop`.
 *  · Borrar una edición arrastra todo lo suyo; quien tiene talleres o
 *    exposiciones no se puede borrar (solo desactivar).
 *
 * Los nombres de restricción son explícitos y coinciden con los de las
 * entidades: así `migration:generate --check` confirma que el código y la
 * base de datos describen exactamente el mismo esquema.
 */
export class Inicial1789603200000 implements MigrationInterface {
  name = 'Inicial1789603200000';

  public async up(consulta: QueryRunner): Promise<void> {
    await consulta.query(`
      CREATE TABLE "usuarios" (
        "id"               serial      NOT NULL,
        "nombres"          text        NOT NULL,
        "apellidos"        text        NOT NULL,
        "rol"              text        NOT NULL,
        "correo"           text        NOT NULL,
        "fono"             text,
        "auth0_id"         text,
        "estado"           boolean     NOT NULL DEFAULT true,
        "fecha_creado"     timestamptz NOT NULL DEFAULT now(),
        "fecha_modificado" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "usuarios_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "usuarios_correo_key" UNIQUE ("correo"),
        CONSTRAINT "usuarios_auth0_id_key" UNIQUE ("auth0_id"),
        CONSTRAINT "chk_usuarios_rol"
          CHECK ("rol" IN ('expositor', 'tallerista', 'organizador', 'administrador'))
      )
    `);

    await consulta.query(`
      CREATE TABLE "workshops" (
        "id"                serial      NOT NULL,
        "nombre"            text        NOT NULL,
        "edicion"           int         NOT NULL,
        "fecha"             timestamptz NOT NULL,
        "lugar"             text        NOT NULL,
        "max_organizadores" int         NOT NULL,
        "fecha_creado"      timestamptz NOT NULL DEFAULT now(),
        "fecha_modificado"  timestamptz NOT NULL DEFAULT now(),
        "estado"            boolean     NOT NULL,
        "slug"              text        NOT NULL,
        "descripcion"       text,
        "imagen"            text,
        CONSTRAINT "workshops_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "workshops_slug_key" UNIQUE ("slug")
      )
    `);

    await consulta.query(`
      CREATE TABLE "exposiciones" (
        "id"               serial      NOT NULL,
        "titulo"           text        NOT NULL,
        "organizacion"     text        NOT NULL,
        "descrip_corta"    text        NOT NULL,
        "descripcion"      text        NOT NULL,
        "fecha"            timestamptz,
        "lugar"            text        NOT NULL,
        "etiquetas"        text[]      NOT NULL,
        "correo"           text        NOT NULL,
        "fono"             text,
        "imagen"           text,
        "img_expositor"    text,
        "fecha_creado"     timestamptz NOT NULL DEFAULT now(),
        "fecha_modificado" timestamptz NOT NULL DEFAULT now(),
        "fk_expositor"     int         NOT NULL,
        "fk_workshop"      int         NOT NULL,
        CONSTRAINT "exposiciones_pkey" PRIMARY KEY ("id")
      )
    `);

    await consulta.query(`
      CREATE TABLE "talleres" (
        "id"               serial      NOT NULL,
        "titulo"           text        NOT NULL,
        "descrip_corta"    text        NOT NULL,
        "descripcion"      text        NOT NULL,
        "fecha"            timestamptz,
        "lugar"            text        NOT NULL,
        "etiquetas"        text[]      NOT NULL,
        "correo"           text        NOT NULL,
        "fono"             text,
        "imagen"           text,
        "img_tallerista"   text,
        "max_cupos"        int         NOT NULL,
        "requisitos"       text,
        "fecha_creado"     timestamptz NOT NULL DEFAULT now(),
        "fecha_modificado" timestamptz NOT NULL DEFAULT now(),
        "estado"           boolean     NOT NULL,
        "fk_tallerista"    int         NOT NULL,
        "fk_workshop"      int         NOT NULL,
        CONSTRAINT "talleres_pkey" PRIMARY KEY ("id")
      )
    `);

    await consulta.query(`
      CREATE TABLE "cronogramas" (
        "id"          serial NOT NULL,
        "titulo"      text   NOT NULL,
        "descripcion" text   NOT NULL,
        "hora"        text   NOT NULL,
        "orden"       int    NOT NULL,
        "fk_workshop" int    NOT NULL,
        CONSTRAINT "cronogramas_pkey" PRIMARY KEY ("id")
      )
    `);

    await consulta.query(`
      CREATE TABLE "talleres_inscrip" (
        "id"           serial      NOT NULL,
        "correo"       text        NOT NULL,
        "fecha_creado" timestamptz NOT NULL DEFAULT now(),
        "fk_taller"    int         NOT NULL,
        CONSTRAINT "talleres_inscrip_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "talleres_inscrip_correo_fk_taller_key" UNIQUE ("correo", "fk_taller")
      )
    `);

    await consulta.query(`
      CREATE TABLE "postulaciones" (
        "id"           serial      NOT NULL,
        "nombres"      text        NOT NULL,
        "apellidos"    text        NOT NULL,
        "correo"       text        NOT NULL,
        "fono"         text,
        "organizacion" text        NOT NULL,
        "modalidad"    text        NOT NULL,
        "titulo"       text        NOT NULL,
        "resumen"      text        NOT NULL,
        "requisitos"   text,
        "fecha_creado" timestamptz NOT NULL DEFAULT now(),
        "estado"       text        NOT NULL DEFAULT 'pendiente',
        "fk_workshop"  int         NOT NULL,
        CONSTRAINT "postulaciones_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "chk_postulaciones_modalidad" CHECK ("modalidad" IN ('exposicion', 'taller')),
        CONSTRAINT "chk_postulaciones_estado"
          CHECK ("estado" IN ('pendiente', 'aceptada', 'rechazada'))
      )
    `);

    await consulta.query(`
      CREATE TABLE "contenidos" (
        "id"               serial      NOT NULL,
        "clave"            text        NOT NULL,
        "valor"            text,
        "seccion"          text        NOT NULL,
        "fecha_modificado" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "contenidos_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "contenidos_clave_key" UNIQUE ("clave")
      )
    `);

    await consulta.query(`
      CREATE TABLE "archivos" (
        "id"            serial      NOT NULL,
        "nombre"        text        NOT NULL,
        "extension"     text        NOT NULL,
        "tipo_mime"     text        NOT NULL,
        "peso_bytes"    bigint      NOT NULL,
        "nro_descargas" int         NOT NULL DEFAULT 0,
        "path"          text        NOT NULL,
        "fecha_creado"  timestamptz NOT NULL DEFAULT now(),
        "fk_workshop"   int,
        "fk_taller"     int,
        "fk_exposicion" int,
        "fk_subido_por" int,
        CONSTRAINT "archivos_pkey" PRIMARY KEY ("id")
      )
    `);

    // ─── Claves foráneas ──────────────────────────────────────────────────
    // Todo lo que pertenece a una edición cae con ella (CASCADE). Las personas
    // no: quien tiene talleres o exposiciones se desactiva, no se borra
    // (RESTRICT). Un archivo sobrevive a quien lo subió (SET NULL).
    const claves: [tabla: string, nombre: string, columna: string, destino: string, alBorrar: string][] = [
      ['exposiciones', 'fk_exposiciones_fk_workshop_workshops_id', 'fk_workshop', 'workshops', 'CASCADE'],
      ['exposiciones', 'fk_exposiciones_fk_expositor_usuarios_id', 'fk_expositor', 'usuarios', 'RESTRICT'],
      ['talleres', 'fk_talleres_fk_workshop_workshops_id', 'fk_workshop', 'workshops', 'CASCADE'],
      ['talleres', 'fk_talleres_fk_tallerista_usuarios_id', 'fk_tallerista', 'usuarios', 'RESTRICT'],
      ['cronogramas', 'fk_cronogramas_fk_workshop_workshops_id', 'fk_workshop', 'workshops', 'CASCADE'],
      ['talleres_inscrip', 'fk_talleres_inscrip_fk_taller_talleres_id', 'fk_taller', 'talleres', 'CASCADE'],
      ['postulaciones', 'fk_postulaciones_fk_workshop_workshops_id', 'fk_workshop', 'workshops', 'CASCADE'],
      ['archivos', 'fk_archivos_fk_workshop_workshops_id', 'fk_workshop', 'workshops', 'CASCADE'],
      ['archivos', 'fk_archivos_fk_taller_talleres_id', 'fk_taller', 'talleres', 'CASCADE'],
      ['archivos', 'fk_archivos_fk_exposicion_exposiciones_id', 'fk_exposicion', 'exposiciones', 'CASCADE'],
      ['archivos', 'fk_archivos_fk_subido_por_usuarios_id', 'fk_subido_por', 'usuarios', 'SET NULL'],
    ];

    for (const [tabla, nombre, columna, destino, alBorrar] of claves) {
      await consulta.query(
        `ALTER TABLE "${tabla}" ADD CONSTRAINT "${nombre}" ` +
          `FOREIGN KEY ("${columna}") REFERENCES "${destino}"("id") ` +
          `ON DELETE ${alBorrar} ON UPDATE NO ACTION`,
      );
    }
  }

  public async down(consulta: QueryRunner): Promise<void> {
    // Primero las tablas que apuntan a otras, para no chocar con sus claves.
    for (const tabla of [
      'archivos', 'contenidos', 'postulaciones', 'talleres_inscrip', 'cronogramas',
      'talleres', 'exposiciones', 'workshops', 'usuarios',
    ]) {
      await consulta.query(`DROP TABLE "${tabla}"`);
    }
  }
}
