import {
  Check, Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn,
} from 'typeorm';
import { Workshop } from '../../workshops/entidades/workshop.entidad';

export enum ModalidadPostulacion {
  EXPOSICION = 'exposicion',
  TALLER = 'taller',
}

export enum EstadoPostulacion {
  PENDIENTE = 'pendiente',
  ACEPTADA = 'aceptada',
  RECHAZADA = 'rechazada',
}

/**
 * Propuesta enviada desde el formulario público para exponer o dar un taller
 * en una edición concreta. Quien postula no necesita cuenta: si se acepta, el
 * administrador le da de alta.
 */
@Entity('postulaciones')
// Texto con restricción en vez de booleano o enum de PostgreSQL: el valor se
// lee sin tener que recordar qué significa `true`.
@Check('chk_postulaciones_modalidad', `"modalidad" IN ('exposicion', 'taller')`)
@Check('chk_postulaciones_estado', `"estado" IN ('pendiente', 'aceptada', 'rechazada')`)
@Check('chk_postulaciones_nombre_apellido', `char_length("nombre_apellido") <= 35`)
export class Postulacion {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'postulaciones_pkey' })
  id: number;

  @Column({ name: 'nombre_apellido', type: 'text' })
  nombreApellido: string;

  @Column({ type: 'text' })
  correo: string;

  @Column({ type: 'text', nullable: true })
  fono: string | null;

  @Column({ type: 'text' })
  organizacion: string;

  @Column({ type: 'text' })
  modalidad: ModalidadPostulacion;

  @Column({ type: 'text' })
  titulo: string;

  @Column({ type: 'text' })
  resumen: string;

  /** Solo tiene sentido en los talleres. */
  @Column({ type: 'text', nullable: true })
  requisitos: string | null;

  @CreateDateColumn({ name: 'fecha_creado', type: 'timestamptz' })
  fechaCreado: Date;

  @Column({ type: 'text', default: EstadoPostulacion.PENDIENTE })
  estado: EstadoPostulacion;

  @Column({ name: 'fk_workshop', type: 'int' })
  fkWorkshop: number;

  @ManyToOne(() => Workshop, (workshop) => workshop.postulaciones, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'fk_workshop',
    foreignKeyConstraintName: 'fk_postulaciones_fk_workshop_workshops_id',
  })
  workshop: Workshop;
}
