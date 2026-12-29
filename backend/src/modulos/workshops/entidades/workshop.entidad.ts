import {
  Check, Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, Unique, UpdateDateColumn,
} from 'typeorm';
import { Taller } from '../../talleres/entidades/taller.entidad';
import { Exposicion } from '../../expositores/entidades/exposicion.entidad';
import { EventoCronograma } from '../../cronograma/entidades/evento-cronograma.entidad';
import { Archivo } from '../../archivos/entidades/archivo.entidad';
import { Postulacion } from '../../postulaciones/entidades/postulacion.entidad';
import { Usuario } from '../../usuarios/entidades/usuario.entidad';
import { InscripcionWorkshop } from './inscripcion-workshop.entidad';

/**
 * Cada fila es una instancia independiente del Workshop
 * (una edición completa, con su propio contenido).
 */
@Entity('workshops')
@Unique('workshops_slug_key', ['slug'])
@Unique('workshops_orden_visual_key', ['ordenVisual'])
@Check('chk_workshops_titulo', `char_length("titulo") <= 20`)
export class Workshop {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'workshops_pkey' })
  id: number;

  /**
   * «Primavera 2025»: lo que va tras «Workshop» en los listados. Ya no hay
   * número de edición; las ediciones se ordenan por `ordenVisual`.
   */
  @Column({ type: 'text' })
  titulo: string;

  /**
   * Sin zona horaria: es la hora de Chile, y el backend corre en esa zona para
   * leerla bien (`TZ` en el Dockerfile).
   */
  @Column({ type: 'timestamp' })
  fecha: Date;

  @Column({ type: 'text' })
  lugar: string;

  /**
   * El «ojo» de «Todas las ediciones»: pública (`true`) o privada.
   *
   * Junto con `ordenVisual` decide qué edición anuncia el menú: la última
   * de entre las públicas.
   */
  @Column({ type: 'boolean' })
  estado: boolean;

  @Column({ name: 'orden_visual', type: 'int' })
  ordenVisual: number;

  @Column({ name: 'en_vivo', type: 'boolean', default: false })
  enVivo: boolean;

  @Column({ type: 'text' })
  slug: string;

  @Column({ type: 'text', nullable: true })
  descripcion: string | null;

  /** Ruta de la imagen de portada. */
  @Column({ type: 'text', nullable: true })
  imagen: string | null;

  /**
   * Enlace a la transmisión en vivo en YouTube. Sin él, el botón
   * «Transmisión» de la edición queda desactivado.
   */
  @Column({ name: 'enlace_ytb', type: 'text', nullable: true })
  enlaceYtb: string | null;

  /**
   * Postulaciones de la edición: abiertas (`true`) o cerradas. Nace cerrada.
   *
   * La propiedad no se llama como la columna porque `postulaciones` ya es la
   * relación con las postulaciones recibidas, más abajo.
   */
  @Column({ name: 'postulaciones', type: 'boolean', default: false })
  postulacionesAbiertas: boolean;

  /**
   * Inscripciones de la edición: abiertas (`true`) o cerradas. Nace cerrada.
   * Como en `postulacionesAbiertas`, `inscripciones` es la relación, más abajo.
   */
  @Column({ name: 'inscripciones', type: 'boolean', default: false })
  inscripcionesAbiertas: boolean;

  @OneToMany(() => Exposicion, (exposicion) => exposicion.workshop)
  exposiciones: Exposicion[];

  @OneToMany(() => Taller, (taller) => taller.workshop)
  talleres: Taller[];

  @OneToMany(() => EventoCronograma, (evento) => evento.workshop)
  cronograma: EventoCronograma[];

  @OneToMany(() => Archivo, (archivo) => archivo.workshop)
  archivos: Archivo[];

  @OneToMany(() => Postulacion, (postulacion) => postulacion.workshop)
  postulaciones: Postulacion[];

  @OneToMany(() => InscripcionWorkshop, (inscripcion) => inscripcion.workshop)
  inscripciones: InscripcionWorkshop[];

  /**
   * Personas vinculadas a esta edición (`usuarios.fk_workshop`): sus
   * organizadores —como mucho `MAXIMO_ORGANIZADORES`— y los talleristas y
   * expositores a los que se les pueden asignar sus actividades.
   */
  @OneToMany(() => Usuario, (usuario) => usuario.workshop)
  vinculados: Usuario[];

  @CreateDateColumn({ name: 'fecha_creado', type: 'timestamptz' })
  fechaCreado: Date;

  @UpdateDateColumn({ name: 'fecha_modificado', type: 'timestamptz' })
  fechaModificado: Date;
}
