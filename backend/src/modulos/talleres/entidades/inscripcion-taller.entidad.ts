import {
  Check, Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn, Unique,
} from 'typeorm';
import { Taller } from './taller.entidad';

/**
 * Inscripción a un taller: quién se inscribe (nombre, género, edad,
 * ocupación) y cómo contactarlo (correo y, si quiere, WhatsApp). No hace
 * falta cuenta en la plataforma.
 */
@Entity('talleres_inscrip')
// La unicidad la garantiza la base de datos y no solo el servicio: dos
// peticiones simultáneas con el mismo correo no pueden colarse las dos.
@Unique('talleres_inscrip_correo_fk_taller_key', ['correo', 'fkTaller'])
// La edad, de dos cifras como mucho.
@Check('chk_talleres_inscrip_edad', `"edad" BETWEEN 1 AND 99`)
@Check('chk_talleres_inscrip_nombre_apellido', `char_length("nombre_apellido") <= 35`)
export class InscripcionTaller {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'talleres_inscrip_pkey' })
  id: number;

  @Column({ name: 'nombre_apellido', type: 'text' })
  nombreApellido: string;

  @Column({ type: 'text' })
  genero: string;

  @Column({ type: 'int' })
  edad: number;

  @Column({ type: 'text' })
  ocupacion: string;

  @Column({ type: 'text' })
  correo: string;

  /** Opcional. */
  @Column({ type: 'text', nullable: true })
  fono: string | null;

  @Column({ name: 'cumple_requisitos', type: 'boolean', nullable: true })
  cumpleRequisitos: boolean | null;

  @CreateDateColumn({ name: 'fecha_inscrito', type: 'timestamptz' })
  fechaInscrito: Date;

  @Column({ name: 'fk_taller', type: 'int' })
  fkTaller: number;

  @ManyToOne(() => Taller, (taller) => taller.inscripciones, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'fk_taller',
    foreignKeyConstraintName: 'fk_talleres_inscrip_fk_taller_talleres_id',
  })
  taller: Taller;
}
