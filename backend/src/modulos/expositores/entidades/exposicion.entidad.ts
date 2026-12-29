import {
  Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, OneToMany, PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Workshop } from '../../workshops/entidades/workshop.entidad';
import { Usuario } from '../../usuarios/entidades/usuario.entidad';
import { Archivo } from '../../archivos/entidades/archivo.entidad';

/**
 * Una exposición, que es también la tarjeta de la sección «Expositores» de su edición.
 *
 * La crean los organizadores y no necesita cuenta: el nombre visible vive
 * aquí. Asignarla a una cuenta de expositor es opcional y solo da permisos:
 * esa persona puede afinar su información y subir sus documentos.
 */
@Entity('exposiciones')
export class Exposicion {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'exposiciones_pkey' })
  id: number;

  /** Nombre de quien expone —o de los dos, si la dan dos personas—, tal como se muestra. */
  @Column({ name: 'nom_expositores', type: 'text' })
  nomExpositores: string;

  @Column({ type: 'text' })
  titulo: string;

  /** Empresa, institución o «Tesista», mostrada en la tarjeta. */
  @Column({ type: 'text' })
  organizacion: string;

  /** El «pequeño contexto» de la tarjeta del expositor y de su página. */
  @Column({ type: 'text' })
  descripcion: string;

  @Column({ type: 'text', array: true })
  etiquetas: string[];

  /** Contacto público. Vacío mientras no se conozca. */
  @Column({ type: 'text', nullable: true })
  correo: string | null;

  @Column({ type: 'text', nullable: true })
  fono: string | null;

  /** Foto de la tarjeta del expositor. */
  @Column({ name: 'img_expositor_1', type: 'text', nullable: true })
  imgExpositor1: string | null;

  /**
   * Segunda foto, para cuando la exposición la dan dos personas. Es solo
   * visual, como en los talleres: el encargado —la cuenta asignada en
   * `fk_expositor`— sigue siendo uno, y el nombre de las dos va junto en
   * `nom_expositores`.
   */
  @Column({ name: 'img_expositor_2', type: 'text', nullable: true })
  imgExpositor2: string | null;

  /**
   * La sala en vivo: abierta (`true`), el público puede enviar preguntas y dar
   * su estrella desde la página de la exposición. Nace cerrada, y solo la
   * abren o cierran la persona asignada, el organizador de su edición y el
   * administrador (`PATCH /vivo/exposiciones/:id/sala`), no el PATCH general.
   */
  @Column({ name: 'sala_abierta', type: 'boolean', default: false })
  salaAbierta: boolean;

  @CreateDateColumn({ name: 'fecha_creado', type: 'timestamptz' })
  fechaCreado: Date;

  @UpdateDateColumn({ name: 'fecha_modificado', type: 'timestamptz' })
  fechaModificado: Date;

  // La clave foránea se declara también como columna para que viaje en la
  // respuesta de la API sin tener que cargar la relación entera.
  /** Cuenta asignada, que puede editar esta exposición. `null` = sin asignar. */
  @Column({ name: 'fk_expositor', type: 'int', nullable: true })
  fkExpositor: number | null;

  /** `RESTRICT`: quien tiene exposiciones asignadas no se borra, se desactiva. */
  @ManyToOne(() => Usuario, (usuario) => usuario.exposiciones, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'fk_expositor',
    foreignKeyConstraintName: 'fk_exposiciones_fk_expositor_usuarios_id',
  })
  expositor: Usuario | null;

  @Column({ name: 'fk_workshop', type: 'int' })
  fkWorkshop: number;

  @ManyToOne(() => Workshop, (workshop) => workshop.exposiciones, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'fk_workshop',
    foreignKeyConstraintName: 'fk_exposiciones_fk_workshop_workshops_id',
  })
  workshop: Workshop;

  @OneToMany(() => Archivo, (archivo) => archivo.exposicion)
  documentos: Archivo[];
}
