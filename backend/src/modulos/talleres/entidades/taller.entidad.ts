import {
  Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Workshop } from '../../workshops/entidades/workshop.entidad';
import { Usuario } from '../../usuarios/entidades/usuario.entidad';
import { InscripcionTaller } from './inscripcion-taller.entidad';
import { Archivo } from '../../archivos/entidades/archivo.entidad';

/**
 * Un taller práctico de una edición.
 *
 * Como las exposiciones, lo crean los organizadores sin necesidad de cuenta.
 * Asignarlo a una cuenta de tallerista es opcional y solo da permisos.
 */
@Entity('talleres')
export class Taller {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'talleres_pkey' })
  id: number;

  /** Nombre de quien dicta el taller, tal como se muestra. */
  @Column({ name: 'nom_talleristas', type: 'text' })
  nomTalleristas: string;

  @Column({ type: 'text' })
  titulo: string;

  /** Resumen de la tarjeta del taller y de su página. */
  @Column({ type: 'text' })
  descripcion: string;

  /**
   * `null` mientras la fecha esté «Por definir». Sin zona horaria: es la hora
   * de Chile, y el backend corre en esa zona para leerla bien (`TZ`).
   */
  @Column({ type: 'timestamp', nullable: true })
  fecha: Date | null;

  /** `null` mientras el lugar esté «Por definir». */
  @Column({ type: 'text', nullable: true })
  lugar: string | null;

  @Column({ type: 'text', array: true })
  etiquetas: string[];

  /** Contacto público. Vacío mientras no se conozca. */
  @Column({ type: 'text', nullable: true })
  correo: string | null;

  @Column({ type: 'text', nullable: true })
  fono: string | null;

  /** Foto del tallerista. */
  @Column({ name: 'img_tallerista_1', type: 'text', nullable: true })
  imgTallerista1: string | null;

  /**
   * Segunda foto, para cuando el taller lo dictan dos personas. Es solo
   * visual: el encargado —la cuenta asignada en `fk_tallerista`— sigue siendo
   * uno, y el nombre de las dos va junto en `nom_talleristas`.
   */
  @Column({ name: 'img_tallerista_2', type: 'text', nullable: true })
  imgTallerista2: string | null;

  /** Cupo total. Los ocupados no se guardan: se cuentan en `talleres_inscrip`. */
  @Column({ name: 'max_cupos', type: 'int' })
  maxCupos: number;

  /** Requisitos o material necesario, como párrafo libre. */
  @Column({ type: 'text', nullable: true })
  requisitos: string | null;

  @CreateDateColumn({ name: 'fecha_creado', type: 'timestamptz' })
  fechaCreado: Date;

  @UpdateDateColumn({ name: 'fecha_modificado', type: 'timestamptz' })
  fechaModificado: Date;

  /** Inscripciones abiertas (`true`) o cerradas. */
  @Column({ type: 'boolean' })
  estado: boolean;

  /** Cuenta asignada, que puede editar este taller. `null` = sin asignar. */
  @Column({ name: 'fk_tallerista', type: 'int', nullable: true })
  fkTallerista: number | null;

  /** `RESTRICT`: quien tiene talleres asignados no se borra, se desactiva. */
  @ManyToOne(() => Usuario, (usuario) => usuario.talleres, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'fk_tallerista',
    foreignKeyConstraintName: 'fk_talleres_fk_tallerista_usuarios_id',
  })
  tallerista: Usuario | null;

  @Column({ name: 'fk_workshop', type: 'int' })
  fkWorkshop: number;

  @ManyToOne(() => Workshop, (workshop) => workshop.talleres, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'fk_workshop',
    foreignKeyConstraintName: 'fk_talleres_fk_workshop_workshops_id',
  })
  workshop: Workshop;

  @OneToMany(() => InscripcionTaller, (inscripcion) => inscripcion.taller)
  inscripciones: InscripcionTaller[];

  /** Archivos adjuntos. Mismo nombre que en las exposiciones, para tratarlos igual. */
  @OneToMany(() => Archivo, (archivo) => archivo.taller)
  documentos: Archivo[];

  /**
   * Cupos ocupados. No es columna: lo rellena la consulta contando
   * `talleres_inscrip`, así nunca se desincroniza de las inscripciones.
   */
  inscritos?: number;
}
