import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Dos reglas que hasta ahora solo cumplía el código, y no siempre:
 *
 * - Solo un organizador tiene edición vinculada (`usuarios.fk_workshop`). Al
 *   cambiar de rol a un organizador la conservaba, y quedaba un dato sin
 *   significado. Las filas que ya lo tenían se desvinculan antes.
 * - Un archivo pertenece a una sola cosa: una edición, un taller o una
 *   exposición; y una foto de la galería, a una edición. Con dos claves a la
 *   vez, el permiso se comprobaba sobre una y el archivo aparecía en la otra.
 */
export class CoherenciaUsuariosArchivos1791460800000 implements MigrationInterface {
  name = 'CoherenciaUsuariosArchivos1791460800000';

  public async up(consulta: QueryRunner): Promise<void> {
    await consulta.query(
      `UPDATE "usuarios" SET "fk_workshop" = NULL WHERE "rol" <> 'organizador' AND "fk_workshop" IS NOT NULL`,
    );
    await consulta.query(
      `ALTER TABLE "usuarios" ADD CONSTRAINT "chk_usuarios_edicion_organizador" ` +
        `CHECK ("rol" = 'organizador' OR "fk_workshop" IS NULL)`,
    );
    await consulta.query(
      `ALTER TABLE "archivos" ADD CONSTRAINT "chk_archivos_destino" ` +
        `CHECK (num_nonnulls("fk_workshop", "fk_taller", "fk_exposicion") = 1 ` +
        `AND ("en_galeria" IS NOT TRUE OR "fk_workshop" IS NOT NULL))`,
    );
  }

  public async down(consulta: QueryRunner): Promise<void> {
    // Las ediciones desvinculadas en `up` no se recuperan: no significaban nada.
    await consulta.query(`ALTER TABLE "archivos" DROP CONSTRAINT "chk_archivos_destino"`);
    await consulta.query(`ALTER TABLE "usuarios" DROP CONSTRAINT "chk_usuarios_edicion_organizador"`);
  }
}
