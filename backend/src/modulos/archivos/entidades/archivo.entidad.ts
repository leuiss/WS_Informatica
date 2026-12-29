import {
  Check, Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn,
} from 'typeorm';
import { Workshop } from '../../workshops/entidades/workshop.entidad';
import { Taller } from '../../talleres/entidades/taller.entidad';
import { Exposicion } from '../../expositores/entidades/exposicion.entidad';
import { Usuario } from '../../usuarios/entidades/usuario.entidad';

/**
 * Los dos bloques de la galería de una edición, en el orden en que se ven: el
 * evento principal arriba y los talleres debajo. Los repite `BLOQUES_GALERIA`
 * en `core/modelos/archivo.modelo.ts` del frontend: si cambia uno, cambia el
 * otro (y la restricción de la tabla).
 */
export const BLOQUES_GALERIA = ['evento', 'talleres'] as const;
export type BloqueGaleria = (typeof BLOQUES_GALERIA)[number];

/** Cómo se llama cada bloque en los avisos. */
export const NOMBRES_BLOQUE_GALERIA: Readonly<Record<BloqueGaleria, string>> = {
  evento: 'Evento principal',
  talleres: 'Talleres',
};

/**
 * Datos de un archivo subido. El fichero en sí vive en disco, en `path`.
 *
 * Pertenece a una sola cosa: a una edición
 * (pieza del repositorio o foto de su galería), a un taller o a una exposición
 * (adjuntos). Con dos a la vez, el permiso se comprobaba sobre una y el archivo
 * aparecía en la otra.
 */
@Entity('archivos')
@Check(
  'chk_archivos_destino',
  `num_nonnulls("fk_workshop", "fk_taller", "fk_exposicion") = 1 AND ("en_galeria" IS NOT TRUE OR "fk_workshop" IS NOT NULL)`,
)
// Toda foto de la galería está en uno de sus dos bloques, y nada más lo tiene.
@Check(
  'chk_archivos_bloque_galeria',
  `("en_galeria" IS TRUE AND "bloque_galeria" IN ('evento', 'talleres')) OR ("en_galeria" IS NOT TRUE AND "bloque_galeria" IS NULL)`,
)
export class Archivo {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'archivos_pkey' })
  id: number;

  /** Nombre original, sin extensión. */
  @Column({ type: 'text' })
  nombre: string;

  @Column({ type: 'text' })
  extension: string;

  @Column({ name: 'tipo_mime', type: 'text' })
  tipoMime: string;

  // PostgreSQL devuelve `bigint` como texto para no perder precisión; un
  // archivo nunca se acerca a 2^53 bytes, así que es seguro pasarlo a número.
  @Column({
    name: 'peso_bytes',
    type: 'bigint',
    transformer: { to: (valor: number) => valor, from: (valor: string) => Number(valor) },
  })
  pesoBytes: number;

  @Column({ name: 'nro_descargas', type: 'int', default: 0 })
  nroDescargas: number;

  /** Ruta del fichero en el almacenamiento del servidor. */
  @Column({ type: 'text', select: false })
  path: string;

  @CreateDateColumn({ name: 'fecha_creado', type: 'timestamptz' })
  fechaCreado: Date;

  @Column({ name: 'fk_workshop', type: 'int', nullable: true })
  fkWorkshop: number | null;

  @ManyToOne(() => Workshop, (workshop) => workshop.archivos, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'fk_workshop',
    foreignKeyConstraintName: 'fk_archivos_fk_workshop_workshops_id',
  })
  workshop: Workshop | null;

  /**
   * Foto de la galería de la edición, no pieza de su repositorio.
   *
   * Las fotos viven aquí como todo lo demás —misma subida, mismo borrado, mismo
   * servidor de ficheros—, pero se marcan para que el repositorio no se llene
   * con ellas y pierda legibilidad. Admite nulo porque las filas anteriores a
   * la galería no lo traen: `NULL` significa lo mismo que `false`, y por eso
   * las consultas preguntan `IS NOT TRUE` y no `= false`.
   */
  @Column({ name: 'en_galeria', type: 'boolean', nullable: true })
  enGaleria: boolean | null;

  /** Bloque de la galería en el que se ve la foto. Nulo en lo que no es una foto de la galería. */
  @Column({ name: 'bloque_galeria', type: 'text', nullable: true })
  bloqueGaleria: BloqueGaleria | null;

  /**
   * Lugar de la foto en su bloque de la galería, como `workshops.orden_visual`:
   * la de número más alto se ve primero. Una foto subida o pasada a otro bloque
   * recibe el siguiente al más alto del suyo, y así aparece al principio. Nulo
   * en lo que no es una foto de la galería.
   */
  @Column({ name: 'orden_galeria', type: 'int', nullable: true })
  ordenGaleria: number | null;

  @Column({ name: 'fk_taller', type: 'int', nullable: true })
  fkTaller: number | null;

  @ManyToOne(() => Taller, (taller) => taller.documentos, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'fk_taller',
    foreignKeyConstraintName: 'fk_archivos_fk_taller_talleres_id',
  })
  taller: Taller | null;

  @Column({ name: 'fk_exposicion', type: 'int', nullable: true })
  fkExposicion: number | null;

  @ManyToOne(() => Exposicion, (exposicion) => exposicion.documentos, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'fk_exposicion',
    foreignKeyConstraintName: 'fk_archivos_fk_exposicion_exposiciones_id',
  })
  exposicion: Exposicion | null;

  @Column({ name: 'fk_subido_por', type: 'int', nullable: true })
  fkSubidoPor: number | null;

  /**
   * `SET NULL` y no `RESTRICT`: el archivo sigue siendo útil aunque quien lo
   * subió deje la plataforma, así que borrar a esa persona no lo arrastra.
   */
  @ManyToOne(() => Usuario, { onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'fk_subido_por',
    foreignKeyConstraintName: 'fk_archivos_fk_subido_por_usuarios_id',
  })
  subidoPor: Usuario | null;
}
