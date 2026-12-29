import { Check, Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Workshop } from '../../workshops/entidades/workshop.entidad';

/**
 * Colores de la tarjeta de un evento: el azul de siempre, y el rojo para
 * destacarlo. Los repite `COLORES_EVENTO` en `core/modelos/cronograma.modelo.ts`
 * del frontend: si cambia uno, cambia el otro (y la restricción de la tabla).
 */
export const COLORES_EVENTO = ['azul', 'rojo'] as const;
export type ColorEvento = (typeof COLORES_EVENTO)[number];

/** Un evento del programa horario de una edición. */
@Entity('cronogramas')
// Texto con restricción, como `postulaciones.estado`: el valor se lee sin
// tener que recordar qué significa `true`, y admite un tercer color.
@Check('chk_cronogramas_color', `"color" IN ('azul', 'rojo')`)
export class EventoCronograma {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'cronogramas_pkey' })
  id: number;

  @Column({ type: 'text' })
  titulo: string;

  @Column({ type: 'text' })
  descripcion: string;

  /** Texto libre («15:50»): el cronograma es un programa, no una agenda. */
  @Column({ type: 'text' })
  hora: string;

  /** Posición en el programa, que manda sobre la hora al ordenar. */
  @Column({ type: 'int' })
  orden: number;

  /** Del borde de la tarjeta y del recuadro de la hora. */
  @Column({ type: 'text', default: 'azul' })
  color: ColorEvento;

  @Column({ name: 'fk_workshop', type: 'int' })
  fkWorkshop: number;

  @ManyToOne(() => Workshop, (workshop) => workshop.cronograma, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'fk_workshop',
    foreignKeyConstraintName: 'fk_cronogramas_fk_workshop_workshops_id',
  })
  workshop: Workshop;
}
