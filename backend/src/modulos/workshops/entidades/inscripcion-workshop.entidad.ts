import {
  Check, Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn,
} from 'typeorm';
import { Workshop } from './workshop.entidad';

/**
 * Las opciones del formulario de inscripción. Las repiten `GENEROS_INSCRIPCION`
 * y `OCUPACIONES_INSCRIPCION` en `core/modelos/inscripcion.modelo.ts` del
 * frontend: si cambia uno, cambia el otro. La tabla no las restringe; las
 * comprueba la API.
 */
export const GENEROS_INSCRIPCION = ['Femenino', 'Masculino', 'Otro', 'Prefiero no decirlo'] as const;
export type GeneroInscripcion = (typeof GENEROS_INSCRIPCION)[number];

/** «Soy:» estudiante de media, estudiante universitario, profesional u otro. */
export const OCUPACIONES_INSCRIPCION = ['estudiante-media', 'estudiante-universitario', 'profesional', 'otro'] as const;
export type OcupacionInscripcion = (typeof OCUPACIONES_INSCRIPCION)[number];

/**
 * Inscripción de una persona a una edición del workshop: los datos del
 * formulario de inscripción. Quien se inscribe no necesita cuenta.
 */
@Entity('inscripciones')
@Check('chk_inscripciones_edad', `"edad" BETWEEN 1 AND 99`)
@Check('chk_inscripciones_nombre_apellido', `char_length("nombre_apellido") <= 35`)
export class InscripcionWorkshop {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'inscripciones_pkey' })
  id: number;

  @Column({ name: 'nombre_apellido', type: 'text' })
  nombreApellido: string;

  @Column({ type: 'text' })
  genero: GeneroInscripcion;

  @Column({ type: 'int' })
  edad: number;

  @Column({ type: 'text' })
  ocupacion: OcupacionInscripcion;

  /** La pone la base de datos al insertar la fila. */
  @CreateDateColumn({ name: 'fecha_inscrito', type: 'timestamptz' })
  fechaInscrito: Date;

  @Column({ name: 'fk_workshop', type: 'int' })
  fkWorkshop: number;

  // Cae con su edición, como todo lo que pertenece a ella.
  @ManyToOne(() => Workshop, (workshop) => workshop.inscripciones, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'fk_workshop',
    foreignKeyConstraintName: 'fk_inscripciones_fk_workshop_workshops_id',
  })
  workshop: Workshop;
}
