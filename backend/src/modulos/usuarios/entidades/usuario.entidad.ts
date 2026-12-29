import {
  Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, OneToMany,
  PrimaryGeneratedColumn, Unique, UpdateDateColumn,
} from 'typeorm';
import { Rol } from '../../../common/enums/rol.enum';
import { Taller } from '../../talleres/entidades/taller.entidad';
import { Exposicion } from '../../expositores/entidades/exposicion.entidad';
import { Workshop } from '../../workshops/entidades/workshop.entidad';
import { Equipo } from '../../organizacion/entidades/equipo.entidad';

/**
 * Persona con cuenta en la plataforma.
 *
 * Solo el administrador da de alta: sin fila aquí, un token válido de Auth0
 * recibe 403. Expositores y talleristas también necesitan su fila antes de
 * tener tarjeta, porque su exposición o taller apunta a ella.
 */
@Entity('usuarios')
@Unique('usuarios_correo_key', ['correo'])
@Unique('usuarios_auth0_id_key', ['auth0Id'])
// `rol` es texto y no un tipo enum de PostgreSQL: añadir un rol es cambiar
// esta restricción, no un ALTER TYPE que no se puede deshacer.
@Check('chk_usuarios_rol', `"rol" IN ('expositor', 'tallerista', 'organizador', 'administrador', 'colaborador')`)
// El administrador alcanza a todas las ediciones: una vinculada sería en él un
// dato que no significa nada y confunde al leer la tabla.
@Check('chk_usuarios_edicion_sin_admin', `"rol" <> 'administrador' OR "fk_workshop" IS NULL`)
// Los equipos de la organización previa se forman solo con colaboradores: el
// organizador los gestiona todos sin pertenecer a ninguno.
@Check('chk_usuarios_equipo_colaborador', `"rol" = 'colaborador' OR "fk_equipo" IS NULL`)
@Index('idx_usuarios_fk_equipo', ['fkEquipo'])
@Check('chk_usuarios_correo_minusculas', `"correo" = LOWER(BTRIM("correo"))`)
@Check('chk_usuarios_nombre_apellido', `char_length("nombre_apellido") <= 35`)
export class Usuario {
  @PrimaryGeneratedColumn({ primaryKeyConstraintName: 'usuarios_pkey' })
  id: number;

  @Column({ name: 'nombre_apellido', type: 'text' })
  nombreApellido: string;

  /** Sin valor por defecto: quien da de alta a alguien elige siempre su rol. */
  @Column({ type: 'text' })
  rol: Rol;

  @Column({ type: 'text' })
  correo: string;

  @Column({ type: 'text', nullable: true })
  fono: string | null;

  /** Identificador que entrega Auth0 (`sub` del token). */
  @Column({ name: 'auth0_id', type: 'text', nullable: true })
  auth0Id: string | null;

  /** Cuenta activa. Desactivada, el guard rechaza a la persona con 403. */
  @Column({ type: 'boolean', default: true })
  estado: boolean;

  /**
   * Edición a la que está vinculada la persona. `null` = ninguna.
   *
   * Nota 1) de la Tabla RBAC v13: «Los usuarios Organizadores están vinculados
   * sólo a una edición de workshop específica, debido a ésto no pueden
   * modificar ediciones anteriores.» De ahí que sea una columna y no una tabla
   * intermedia: la relación es de uno a uno por su propia definición.
   *
   * Al tallerista y al expositor no les da ningún permiso —se limitan a la
   * actividad que tienen asignada—, pero solo se les puede asignar un taller o
   * una exposición de esta edición (`buscarPersonaConRol`). El administrador
   * no se limita a nada, y en él es siempre `null`
   * (`chk_usuarios_edicion_sin_admin`).
   */
  @Column({ name: 'fk_workshop', type: 'int', nullable: true })
  fkWorkshop: number | null;

  /** `SET NULL`: borrar una edición desvincula a sus personas, no las borra. */
  @ManyToOne(() => Workshop, (workshop) => workshop.vinculados, { onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'fk_workshop',
    foreignKeyConstraintName: 'fk_usuarios_fk_workshop_workshops_id',
  })
  workshop: Workshop | null;

  /**
   * Equipo de la organización previa al que pertenece, o `null`. Solo lo
   * tiene un colaborador (`chk_usuarios_equipo_colaborador`), y uno solo a la
   * vez: por eso es una columna y no una tabla intermedia, como la edición
   * vinculada. El equipo es siempre de esa misma edición: lo comprueba
   * `OrganizacionService` al asignarlo, y `UsuariosService` no deja cambiarle
   * la edición ni el rol mientras lo tenga.
   */
  @Column({ name: 'fk_equipo', type: 'int', nullable: true })
  fkEquipo: number | null;

  /** `SET NULL`: borrar un equipo deja a sus colaboradores sin equipo, no los borra. */
  @ManyToOne(() => Equipo, (equipo) => equipo.miembros, { onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'fk_equipo',
    foreignKeyConstraintName: 'fk_usuarios_fk_equipo_equipos_id',
  })
  equipo: Equipo | null;

  @OneToMany(() => Taller, (taller) => taller.tallerista)
  talleres: Taller[];

  @OneToMany(() => Exposicion, (exposicion) => exposicion.expositor)
  exposiciones: Exposicion[];

  @CreateDateColumn({ name: 'fecha_creado', type: 'timestamptz' })
  fechaCreado: Date;

  @UpdateDateColumn({ name: 'fecha_modificado', type: 'timestamptz' })
  fechaModificado: Date;
}
