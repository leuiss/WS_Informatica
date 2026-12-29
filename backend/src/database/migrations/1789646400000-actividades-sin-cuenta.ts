import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Exposiciones y talleres ya no necesitan una cuenta para existir.
 *
 * El orden de carga pasa a ser: los organizadores crean la actividad, la
 * completan y, si quieren, la asignan a una persona con cuenta para que la
 * afine y suba sus archivos. Por eso:
 *  · `fk_expositor` y `fk_tallerista` admiten nulo: asignar es opcional.
 *  · El nombre visible sale de una columna propia, porque sin cuenta no hay
 *    `usuarios.nombres` que mostrar. Las filas existentes lo heredan de su
 *    cuenta.
 *  · `correo` admite nulo: ya no hay cuenta de la que tomar el contacto, y al
 *    crear la actividad puede no conocerse todavía.
 */
export class ActividadesSinCuenta1789646400000 implements MigrationInterface {
  name = 'ActividadesSinCuenta1789646400000';

  public async up(consulta: QueryRunner): Promise<void> {
    for (const [tabla, columna, clave] of [
      ['exposiciones', 'nombre_expositor', 'fk_expositor'],
      ['talleres', 'nombre_tallerista', 'fk_tallerista'],
    ]) {
      await consulta.query(`ALTER TABLE "${tabla}" ADD "${columna}" text`);
      await consulta.query(
        `UPDATE "${tabla}" t SET "${columna}" = u."nombres" || ' ' || u."apellidos" ` +
          `FROM "usuarios" u WHERE u."id" = t."${clave}"`,
      );
      await consulta.query(`ALTER TABLE "${tabla}" ALTER COLUMN "${columna}" SET NOT NULL`);
      await consulta.query(`ALTER TABLE "${tabla}" ALTER COLUMN "${clave}" DROP NOT NULL`);
      await consulta.query(`ALTER TABLE "${tabla}" ALTER COLUMN "correo" DROP NOT NULL`);
    }
  }

  /**
   * Solo se puede revertir si todas las actividades tienen cuenta asignada y
   * correo: con alguna sin ellos, PostgreSQL rechaza volver a `NOT NULL`, y es
   * preferible a inventar datos.
   */
  public async down(consulta: QueryRunner): Promise<void> {
    for (const [tabla, columna, clave] of [
      ['exposiciones', 'nombre_expositor', 'fk_expositor'],
      ['talleres', 'nombre_tallerista', 'fk_tallerista'],
    ]) {
      await consulta.query(`ALTER TABLE "${tabla}" ALTER COLUMN "correo" SET NOT NULL`);
      await consulta.query(`ALTER TABLE "${tabla}" ALTER COLUMN "${clave}" SET NOT NULL`);
      await consulta.query(`ALTER TABLE "${tabla}" DROP COLUMN "${columna}"`);
    }
  }
}
