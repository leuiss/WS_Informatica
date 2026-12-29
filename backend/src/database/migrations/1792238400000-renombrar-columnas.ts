import { MigrationInterface, QueryRunner } from 'typeorm';

const CAMBIOS: [tabla: string, antes: string, despues: string][] = [
  ['talleres_inscrip', 'whatsapp', 'fono'],
  ['talleres', 'nombre_tallerista', 'nom_talleristas'],
  ['talleres', 'img_tallerista', 'img_tallerista_1'],
  ['exposiciones', 'nombre_expositor', 'nom_expositores'],
  ['exposiciones', 'img_expositor', 'img_expositor_1'],
  ['workshops', 'nombre', 'titulo'],
];

export class RenombrarColumnas1792238400000 implements MigrationInterface {
  name = 'RenombrarColumnas1792238400000';

  public async up(consulta: QueryRunner): Promise<void> {
    for (const [tabla, antes, despues] of CAMBIOS) {
      await consulta.query(`ALTER TABLE "${tabla}" RENAME COLUMN "${antes}" TO "${despues}"`);
    }
  }

  public async down(consulta: QueryRunner): Promise<void> {
    for (const [tabla, antes, despues] of [...CAMBIOS].reverse()) {
      await consulta.query(`ALTER TABLE "${tabla}" RENAME COLUMN "${despues}" TO "${antes}"`);
    }
  }
}
