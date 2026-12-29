import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Vincula a un usuario con una edición (`usuarios.fk_workshop`).
 *
 * Lo pide la Tabla RBAC v5: casi todo lo que puede un organizador es «sólo de
 * su workshop vinculado», y su nota 1) dice que cada organizador pertenece a
 * una única edición. Al ser una relación de uno a uno no hace falta tabla
 * intermedia: basta una columna, que admite nulo porque para los demás roles
 * —y para un organizador recién creado— no hay edición que vincular.
 *
 * `SET NULL` al borrar: eliminar una edición desvincula a sus organizadores y
 * los deja sin alcance, que es el estado seguro; borrarlos sería perder gente.
 */
export class OrganizadorVinculado1789819200000 implements MigrationInterface {
  name = 'OrganizadorVinculado1789819200000';

  public async up(consulta: QueryRunner): Promise<void> {
    await consulta.query(`ALTER TABLE "usuarios" ADD "fk_workshop" int`);
    await consulta.query(
      `ALTER TABLE "usuarios" ADD CONSTRAINT "fk_usuarios_fk_workshop_workshops_id" ` +
        `FOREIGN KEY ("fk_workshop") REFERENCES "workshops"("id") ` +
        `ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(consulta: QueryRunner): Promise<void> {
    await consulta.query(
      `ALTER TABLE "usuarios" DROP CONSTRAINT "fk_usuarios_fk_workshop_workshops_id"`,
    );
    await consulta.query(`ALTER TABLE "usuarios" DROP COLUMN "fk_workshop"`);
  }
}
