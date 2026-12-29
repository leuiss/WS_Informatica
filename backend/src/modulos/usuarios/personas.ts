import { BadRequestException } from '@nestjs/common';
import { Repository, SelectQueryBuilder } from 'typeorm';
import { Usuario } from './entidades/usuario.entidad';
import { Rol } from '../../common/enums/rol.enum';

/**
 * Añade a una consulta la persona a cargo (expositor, tallerista, quien subió
 * un archivo) con **solo** lo que se puede enseñar en público.
 *
 * Esas rutas no piden sesión: cargar la relación entera expondría a cualquier
 * visitante el correo personal, el teléfono, el rol y el `auth0_id`.
 */
export function unirPersonaPublica<T extends object>(
  consulta: SelectQueryBuilder<T>,
  relacion: string,
  alias: string,
): SelectQueryBuilder<T> {
  return consulta
    .leftJoin(relacion, alias)
    .addSelect([`${alias}.id`, `${alias}.nombreApellido`]);
}

/**
 * La persona a la que se asigna una tarjeta tiene que existir ya, con el rol
 * que corresponde y vinculada a la edición de la actividad (`fk_workshop`):
 * primero se da de alta, se vincula a su edición y después se le asigna su
 * exposición o su taller. Sin mirar la edición, cualquier tallerista podía
 * quedarse con un taller de cualquier edición. Devuelve la fila completa para
 * poder usar su correo de respaldo.
 */
export async function buscarPersonaConRol(
  usuarios: Repository<Usuario>,
  id: number | undefined,
  rol: Rol,
  fkWorkshop: number,
): Promise<Usuario> {
  if (!id) {
    throw new BadRequestException(`Indica a qué ${rol} corresponde.`);
  }

  const persona = await usuarios.findOne({ where: { id } });
  if (!persona || persona.rol !== rol) {
    throw new BadRequestException(
      `El usuario ${id} no existe o no tiene el rol «${rol}». Primero hay que darlo de alta con ese rol.`,
    );
  }
  if (persona.fkWorkshop !== fkWorkshop) {
    const actividad = rol === Rol.TALLERISTA ? 'este taller' : 'esta exposición';
    throw new BadRequestException(
      `La cuenta de ${persona.nombreApellido} no está vinculada a la edición de ${actividad}. ` +
        'Vincúlala a esa edición en Usuarios y vuelve a intentarlo.',
    );
  }
  return persona;
}
