import {
  Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Workshop } from '../../workshops/entidades/workshop.entidad';
import { Tarea } from './tarea.entidad';

/**
 * Hitos que admite como mucho la organización de una edición. Lo repite
 * `MAXIMO_HITOS` en `core/modelos/organizacion.modelo.ts` del frontend: si
 * cambia uno, cambia el otro.
 */
export const MAXIMO_HITOS = 12;

/** Largos del título y de la descripción: los repiten `MINIMOS_HITO` y `MAXIMOS_HITO` del frontend. */
export const LARGO_TITULO_HITO = { minimo: 2, maximo: 60 } as const;
export const MAXIMO_DESCRIPCION_HITO = 200;

/**
 * Un plazo común a toda la organización de una edición: el lanzamiento de la
 * difusión, el cierre de las inscripciones, el día del evento… Las tareas de
 * cualquier equipo pueden apuntar a uno (`tareas.fk_hito`), y su progreso son
 * esas tareas completadas sobre el total. Lo ve toda la organización; lo
 * definen sus organizadores.
 */
@Entity('hitos')
@Check('chk_hitos_titulo', `char_length("titulo") BETWEEN 2 AND 60`)
@Check('chk_hitos_descripcion', `char_length("descripcion") <= 200`)
@Index('idx_hitos_fk_workshop', ['fkWorkshop'])
export class Hito {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'hitos_pkey' })
  id: number;

  @Column({ type: 'text' })
  titulo: string;

  @Column({ type: 'text', nullable: true })
  descripcion: string | null;

  /** El día del hito, en hora de Chile. `date`, sin hora, como el plazo de una tarea. */
  @Column({ type: 'date' })
  fecha: string;

  @CreateDateColumn({ name: 'fecha_creado', type: 'timestamptz' })
  fechaCreado: Date;

  @UpdateDateColumn({ name: 'fecha_modificado', type: 'timestamptz' })
  fechaModificado: Date;

  @Column({ name: 'fk_workshop', type: 'int' })
  fkWorkshop: number;

  // Cae con su edición, como todo lo que pertenece a ella.
  @ManyToOne(() => Workshop, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'fk_workshop',
    foreignKeyConstraintName: 'fk_hitos_fk_workshop_workshops_id',
  })
  workshop: Workshop;

  @OneToMany(() => Tarea, (tarea) => tarea.hito)
  tareas: Tarea[];
}
