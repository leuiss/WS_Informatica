import {
  Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique,
} from 'typeorm';
import { Exposicion } from '../../expositores/entidades/exposicion.entidad';

/**
 * Estrella que alguien del público da a una exposición mientras su sala en
 * vivo está abierta: es opcional y solo cuenta. Una por navegador y
 * exposición, y eso lo garantiza la base de datos, no solo el servicio: dos
 * pulsaciones simultáneas no suman dos.
 */
@Entity('estrellas')
@Unique('estrellas_fk_exposicion_dispositivo_key', ['fkExposicion', 'dispositivo'])
export class Estrella {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'estrellas_pkey' })
  id: number;

  /** SHA-256 del identificador del navegador. No se devuelve nunca. */
  @Column({ type: 'text', select: false })
  dispositivo: string;

  @CreateDateColumn({ name: 'fecha_creado', type: 'timestamptz' })
  fechaCreado: Date;

  @Column({ name: 'fk_exposicion', type: 'int' })
  fkExposicion: number;

  @ManyToOne(() => Exposicion, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'fk_exposicion',
    foreignKeyConstraintName: 'fk_estrellas_fk_exposicion_exposiciones_id',
  })
  exposicion: Exposicion;
}
