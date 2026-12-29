import {
  Check, Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn, Unique,
  UpdateDateColumn,
} from 'typeorm';
import { Workshop } from '../../workshops/entidades/workshop.entidad';
import { Usuario } from '../../usuarios/entidades/usuario.entidad';
import { Tarea } from './tarea.entidad';

/**
 * Equipos que admite como mucho la organización de una edición. Lo repite
 * `MAXIMO_EQUIPOS` en `core/modelos/organizacion.modelo.ts` del frontend: si
 * cambia uno, cambia el otro.
 */
export const MAXIMO_EQUIPOS = 8;

/** Largos del nombre y de la descripción: los repiten `MINIMOS_EQUIPO` y `MAXIMOS_EQUIPO` del frontend. */
export const LARGO_NOMBRE_EQUIPO = { minimo: 2, maximo: 40 } as const;
export const MAXIMO_DESCRIPCION_EQUIPO = 300;

/**
 * Un equipo de trabajo de la organización previa de una edición: Difusión,
 * Logística, Financiamiento… Lo forman colaboradores (`usuarios.fk_equipo`),
 * cada uno en un solo equipo, y lo gestionan los organizadores de la edición,
 * que no pertenecen a ninguno.
 */
@Entity('equipos')
// El nombre no se repite dentro de una edición. La base de datos lo frena tal
// cual se escribió; sin distinguir mayúsculas lo comprueba el servicio. Su
// índice, que empieza por la edición, sirve también para buscar sus equipos.
@Unique('equipos_fk_workshop_nombre_key', ['fkWorkshop', 'nombre'])
@Check('chk_equipos_nombre', `char_length("nombre") BETWEEN 2 AND 40`)
@Check('chk_equipos_descripcion', `char_length("descripcion") <= 300`)
export class Equipo {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'equipos_pkey' })
  id: number;

  @Column({ type: 'text' })
  nombre: string;

  /** De qué se encarga el equipo. Opcional. */
  @Column({ type: 'text', nullable: true })
  descripcion: string | null;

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
    foreignKeyConstraintName: 'fk_equipos_fk_workshop_workshops_id',
  })
  workshop: Workshop;

  @OneToMany(() => Usuario, (usuario) => usuario.equipo)
  miembros: Usuario[];

  @OneToMany(() => Tarea, (tarea) => tarea.equipo)
  tareas: Tarea[];
}
