import { Column, Entity, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from 'typeorm';

/**
 * Contenido editable de toda la plataforma (clave → valor): los textos de la
 * página principal, del encabezado y del pie.
 *
 * También guarda los medios globales —la portada de inicio, los logos—, con
 * la ruta del archivo como valor: son igual de únicos que los textos y no
 * pertenecen a ninguna edición. Y, en JSON, lo que se cambió de los logos del
 * carrusel de auspiciadores (`inicio.auspiciadores`, auspiciadores.ts). Los
 * valores por defecto viven en el código del frontend; aquí solo queda lo que
 * el administrador cambió.
 */
@Entity('contenidos')
@Unique('contenidos_clave_key', ['clave'])
export class Contenido {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'contenidos_pkey' })
  id: number;

  @Column({ type: 'text' })
  clave: string;

  @Column({ type: 'text', nullable: true })
  valor: string | null;

  @Column({ type: 'text' })
  seccion: string;

  @UpdateDateColumn({ name: 'fecha_modificado', type: 'timestamptz' })
  fechaModificado: Date;
}
