import {
  Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn,
} from 'typeorm';
import { Usuario } from '../../usuarios/entidades/usuario.entidad';
import { Equipo } from './equipo.entidad';
import { Hito } from './hito.entidad';

/**
 * Los estados de una tarea. Los repite `ESTADOS_TAREA` en
 * `core/modelos/organizacion.modelo.ts` del frontend: si cambia uno, cambia
 * el otro (y la restricción de la tabla).
 */
export const ESTADOS_TAREA = ['pendiente', 'en-curso', 'completada'] as const;
export type EstadoTarea = (typeof ESTADOS_TAREA)[number];

/** Largos del título y de la descripción: los repiten `MINIMOS_TAREA` y `MAXIMOS_TAREA` del frontend. */
export const LARGO_TITULO_TAREA = { minimo: 2, maximo: 80 } as const;
export const MAXIMO_DESCRIPCION_TAREA = 500;

/**
 * Lo que tiene que hacer un equipo antes del workshop, con su plazo. La
 * definen los organizadores de la edición (título, descripción y plazo) y la
 * avanzan los colaboradores del equipo (estado y responsable). El progreso del
 * equipo, y el de toda la organización, son las tareas completadas sobre el
 * total; una que pasó su plazo sin completarse está atrasada, y eso se calcula,
 * no se guarda.
 */
@Entity('tareas')
@Check('chk_tareas_estado', `"estado" IN ('pendiente', 'en-curso', 'completada')`)
@Check('chk_tareas_titulo', `char_length("titulo") BETWEEN 2 AND 80`)
@Check('chk_tareas_descripcion', `char_length("descripcion") <= 500`)
// La fecha en que se completó acompaña siempre al estado: ni una completada
// sin ella ni otra que la conserve.
@Check('chk_tareas_completada', `("estado" = 'completada') = ("fecha_completada" IS NOT NULL)`)
@Index('idx_tareas_fk_equipo', ['fkEquipo'])
@Index('idx_tareas_fk_responsable', ['fkResponsable'])
@Index('idx_tareas_fk_hito', ['fkHito'])
export class Tarea {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'tareas_pkey' })
  id: number;

  @Column({ type: 'text' })
  titulo: string;

  /** Opcional. Solo la ven el equipo y la organización: los demás, título, estado y plazo. */
  @Column({ type: 'text', nullable: true })
  descripcion: string | null;

  @Column({ type: 'text', default: 'pendiente' })
  estado: EstadoTarea;

  /**
   * El día en que tiene que estar completada, en hora de Chile. `date`, sin
   * hora: TypeORM lo lee y lo escribe como texto, «2026-11-03».
   */
  @Column({ type: 'date' })
  plazo: string;

  /** Cuándo se marcó como completada; `null` mientras no lo esté. */
  @Column({ name: 'fecha_completada', type: 'timestamptz', nullable: true })
  fechaCompletada: Date | null;

  @CreateDateColumn({ name: 'fecha_creado', type: 'timestamptz' })
  fechaCreado: Date;

  @UpdateDateColumn({ name: 'fecha_modificado', type: 'timestamptz' })
  fechaModificado: Date;

  @Column({ name: 'fk_equipo', type: 'int' })
  fkEquipo: number;

  // Cae con su equipo, y este con su edición.
  @ManyToOne(() => Equipo, (equipo) => equipo.tareas, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'fk_equipo',
    foreignKeyConstraintName: 'fk_tareas_fk_equipo_equipos_id',
  })
  equipo: Equipo;

  /**
   * Colaborador del equipo que se hace cargo, o `null`. Deja de serlo al salir
   * del equipo (lo quita `OrganizacionService`) o al borrarse su cuenta (`SET NULL`).
   */
  @Column({ name: 'fk_responsable', type: 'int', nullable: true })
  fkResponsable: number | null;

  @ManyToOne(() => Usuario, { onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'fk_responsable',
    foreignKeyConstraintName: 'fk_tareas_fk_responsable_usuarios_id',
  })
  responsable: Usuario | null;

  /**
   * Hito global al que contribuye, o `null`. Es siempre de la misma edición
   * que su equipo: lo comprueba `OrganizacionService`. Borrar el hito no
   * borra la tarea (`SET NULL`).
   */
  @Column({ name: 'fk_hito', type: 'int', nullable: true })
  fkHito: number | null;

  @ManyToOne(() => Hito, (hito) => hito.tareas, { onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'fk_hito',
    foreignKeyConstraintName: 'fk_tareas_fk_hito_hitos_id',
  })
  hito: Hito | null;
}
