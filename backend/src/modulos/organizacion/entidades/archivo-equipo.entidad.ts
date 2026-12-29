import {
  Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn,
} from 'typeorm';
import { Usuario } from '../../usuarios/entidades/usuario.entidad';
import { Equipo } from './equipo.entidad';

/** Archivos que caben en el espacio de un equipo: lo repite `MAXIMO_ARCHIVOS_EQUIPO` del frontend. */
export const MAXIMO_ARCHIVOS_EQUIPO = 30;

/**
 * Un archivo del espacio de trabajo de un equipo de la organización previa. El
 * fichero vive en disco, en `path` (carpeta `equipos` del almacenamiento).
 *
 * Tabla propia y no `archivos` a propósito: allí un archivo sin edición, taller
 * ni exposición se lista y se descarga como público, y lo de un equipo solo lo
 * ven sus colaboradores y quienes organizan la edición.
 */
@Entity('archivos_equipo')
@Index('idx_archivos_equipo_fk_equipo', ['fkEquipo'])
@Index('idx_archivos_equipo_fk_subido_por', ['fkSubidoPor'])
export class ArchivoEquipo {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'archivos_equipo_pkey' })
  id: number;

  /** Nombre original, sin extensión. */
  @Column({ type: 'text' })
  nombre: string;

  @Column({ type: 'text' })
  extension: string;

  @Column({ name: 'tipo_mime', type: 'text' })
  tipoMime: string;

  // Como en `archivos`: PostgreSQL devuelve `bigint` como texto.
  @Column({
    name: 'peso_bytes',
    type: 'bigint',
    transformer: { to: (valor: number) => valor, from: (valor: string) => Number(valor) },
  })
  pesoBytes: number;

  /** Ruta del fichero en el almacenamiento del servidor. */
  @Column({ type: 'text', select: false })
  path: string;

  @CreateDateColumn({ name: 'fecha_creado', type: 'timestamptz' })
  fechaCreado: Date;

  @Column({ name: 'fk_equipo', type: 'int' })
  fkEquipo: number;

  // Cae con su equipo (y el equipo, con su edición). Quien borra recoge antes
  // las rutas: la cascada borra filas, no ficheros.
  @ManyToOne(() => Equipo, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'fk_equipo',
    foreignKeyConstraintName: 'fk_archivos_equipo_fk_equipo_equipos_id',
  })
  equipo: Equipo;

  /** Quién lo subió. `SET NULL`: el archivo sigue sirviendo al equipo aunque esa cuenta se borre. */
  @Column({ name: 'fk_subido_por', type: 'int', nullable: true })
  fkSubidoPor: number | null;

  @ManyToOne(() => Usuario, { onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'fk_subido_por',
    foreignKeyConstraintName: 'fk_archivos_equipo_fk_subido_por_usuarios_id',
  })
  subidoPor: Usuario | null;
}
