import {
  Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn,
} from 'typeorm';
import { Exposicion } from '../../expositores/entidades/exposicion.entidad';

/**
 * Los estados de una pregunta de la sala en vivo. Nace visible; quien modera
 * la oculta si no corresponde o la marca como respondida. Los repite
 * `ESTADOS_PREGUNTA` en `core/modelos/vivo.modelo.ts` del frontend: si cambia
 * uno, cambia el otro (y la restricción de la tabla).
 */
export const ESTADOS_PREGUNTA = ['visible', 'oculta', 'respondida'] as const;
export type EstadoPregunta = (typeof ESTADOS_PREGUNTA)[number];

/** Largos máximos: los repite `MAXIMOS_PREGUNTA` del frontend. */
export const MAXIMO_TEXTO_PREGUNTA = 200;
export const MAXIMO_NOMBRE_PREGUNTA = 35;

/**
 * Pregunta del público a una exposición, enviada desde su página mientras la
 * sala en vivo está abierta. No exige cuenta: quien pregunta se distingue solo
 * por la huella de su navegador (`dispositivo`), que sirve para el tope de
 * preguntas por persona y nunca sale de la API.
 */
@Entity('preguntas')
@Check('chk_preguntas_texto', `char_length("texto") BETWEEN 1 AND ${MAXIMO_TEXTO_PREGUNTA}`)
@Check('chk_preguntas_nombre', `char_length("nombre") <= ${MAXIMO_NOMBRE_PREGUNTA}`)
@Check('chk_preguntas_estado', `"estado" IN ('visible', 'oculta', 'respondida')`)
// Cada lectura de la sala pide las preguntas de una exposición.
@Index('idx_preguntas_fk_exposicion', ['fkExposicion'])
export class Pregunta {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'preguntas_pkey' })
  id: number;

  @Column({ type: 'text' })
  texto: string;

  /** Opcional: sin él, la pregunta se enseña como «Anónimo». */
  @Column({ type: 'text', nullable: true })
  nombre: string | null;

  /** SHA-256 del identificador del navegador. No se devuelve nunca. */
  @Column({ type: 'text', select: false })
  dispositivo: string;

  @Column({ type: 'text', default: 'visible' })
  estado: EstadoPregunta;

  @CreateDateColumn({ name: 'fecha_creado', type: 'timestamptz' })
  fechaCreado: Date;

  @Column({ name: 'fk_exposicion', type: 'int' })
  fkExposicion: number;

  // Cae con su exposición, y esta con su edición.
  @ManyToOne(() => Exposicion, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'fk_exposicion',
    foreignKeyConstraintName: 'fk_preguntas_fk_exposicion_exposiciones_id',
  })
  exposicion: Exposicion;
}
