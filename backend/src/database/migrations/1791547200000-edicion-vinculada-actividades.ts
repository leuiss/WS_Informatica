import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Talleristas y expositores también se vinculan a una edición: solo se les
 * puede asignar un taller o una exposición de la suya. Hasta ahora solo un
 * organizador podía tenerla, y por eso cualquier tallerista podía quedar
 * asignado a un taller de cualquier edición. El administrador sigue sin ella:
 * alcanza a todas.
 *
 * No toca datos: ninguna fila de administrador tiene edición, porque la
 * restricción anterior ya lo impedía.
 */
export class EdicionVinculadaActividades1791547200000 implements MigrationInterface {
  name = 'EdicionVinculadaActividades1791547200000';

  public async up(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "usuarios" DROP CONSTRAINT "chk_usuarios_edicion_organizador"`);
    await consulta.query(
      `ALTER TABLE "usuarios" ADD CONSTRAINT "chk_usuarios_edicion_sin_admin" ` +
        `CHECK ("rol" <> 'administrador' OR "fk_workshop" IS NULL)`,
    );
  }

  public async down(consulta: QueryRunner): Promise<void> {
    // Las ediciones de talleristas y expositores se pierden: la regla anterior
    // no las admitía.
    await consulta.query(`ALTER TABLE "usuarios" DROP CONSTRAINT "chk_usuarios_edicion_sin_admin"`);
    await consulta.query(
      `UPDATE "usuarios" SET "fk_workshop" = NULL WHERE "rol" <> 'organizador' AND "fk_workshop" IS NOT NULL`,
    );
    await consulta.query(
      `ALTER TABLE "usuarios" ADD CONSTRAINT "chk_usuarios_edicion_organizador" ` +
        `CHECK ("rol" = 'organizador' OR "fk_workshop" IS NULL)`,
    );
  }
}
