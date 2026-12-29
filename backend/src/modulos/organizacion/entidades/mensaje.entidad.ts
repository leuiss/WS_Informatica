import {
  Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn,
} from 'typeorm';
import { Workshop } from '../../workshops/entidades/workshop.entidad';
import { Usuario } from '../../usuarios/entidades/usuario.entidad';
import { Equipo } from './equipo.entidad';

/** Caracteres de un mensaje: lo repite `MAXIMO_TEXTO_MENSAJE` del frontend. */
export const MAXIMO_TEXTO_MENSAJE = 1000;

/**
 * Un mensaje de las conversaciones de la organización previa de una edición:
 * la global (`fk_equipo` nulo), que lee toda la organización, o la de un
 * equipo, que solo leen sus colaboradores y quienes organizan la edición.
 */
@Entity('mensajes')
@Check('chk_mensajes_texto', `char_length("texto") BETWEEN 1 AND 1000`)
// Cada lectura pide los últimos de una conversación: la edición, el equipo y el orden.
@Index('idx_mensajes_conversacion', ['fkWorkshop', 'fkEquipo', 'id'])
@Index('idx_mensajes_fk_equipo', ['fkEquipo'])
@Index('idx_mensajes_fk_autor', ['fkAutor'])
export class Mensaje {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'mensajes_pkey' })
  id: number;

  @Column({ type: 'text' })
  texto: string;

  @CreateDateColumn({ name: 'fecha_creado', type: 'timestamptz' })
  fechaCreado: Date;

  @Column({ name: 'fk_workshop', type: 'int' })
  fkWorkshop: number;

  // Cae con su edición, como todo lo que pertenece a ella.
  @ManyToOne(() => Workshop, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'fk_workshop',
    foreignKeyConstraintName: 'fk_mensajes_fk_workshop_workshops_id',
  })
  workshop: Workshop;

  /** Equipo de la conversación, o `null` en la global. La de un equipo cae con él. */
  @Column({ name: 'fk_equipo', type: 'int', nullable: true })
  fkEquipo: number | null;

  @ManyToOne(() => Equipo, { onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'fk_equipo',
    foreignKeyConstraintName: 'fk_mensajes_fk_equipo_equipos_id',
  })
  equipo: Equipo | null;

  /** Quién lo escribió. `SET NULL`: al borrarse su cuenta, el mensaje queda como de una cuenta eliminada. */
  @Column({ name: 'fk_autor', type: 'int', nullable: true })
  fkAutor: number | null;

  @ManyToOne(() => Usuario, { onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'fk_autor',
    foreignKeyConstraintName: 'fk_mensajes_fk_autor_usuarios_id',
  })
  autor: Usuario | null;
}
