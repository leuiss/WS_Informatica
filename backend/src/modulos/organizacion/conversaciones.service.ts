import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Mensaje } from './entidades/mensaje.entidad';
import { Equipo } from './entidades/equipo.entidad';
import { Workshop } from '../workshops/entidades/workshop.entidad';
import { Rol } from '../../common/enums/rol.enum';
import { Accion } from '../../common/enums/accion.enum';
import { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';
import {
  asegurarEnEdicion, asegurarEnEquipo, puedeEnEdicion, puedeEnEquipo,
} from '../../common/rbac/alcance';

/**
 * Mensajes que trae cada lectura: los últimos de la conversación. Lo repite
 * `MENSAJES_POR_LECTURA` del frontend, que lo dice al llegar a ese número.
 */
export const MENSAJES_POR_LECTURA = 100;

/** Un mensaje tal como lo ve quien lee la conversación. */
export interface MensajeConversacion {
  id: number;
  texto: string;
  fechaCreado: Date;
  fkEquipo: number | null;
  /** `null` si su cuenta se borró. */
  autor: { id: number; nombreApellido: string; rol: Rol } | null;
}

function publico(mensaje: Mensaje): MensajeConversacion {
  return {
    id: mensaje.id,
    texto: mensaje.texto,
    fechaCreado: mensaje.fechaCreado,
    fkEquipo: mensaje.fkEquipo,
    autor: mensaje.autor
      ? { id: mensaje.autor.id, nombreApellido: mensaje.autor.nombreApellido, rol: mensaje.autor.rol }
      : null,
  };
}

/**
 * Las conversaciones de la organización previa de una edición.
 *
 * La global la lee toda su organización («Ver el tablero») y escribe en ella
 * quien tiene «Escribir en la conversación global». La de un equipo, leerla y
 * escribir en ella, va con «Entrar al espacio de un equipo»: sus colaboradores
 * y quienes organizan la edición. Para quien no es de la organización, nada de
 * esto existe (404); dentro, un equipo ajeno responde 403, como su espacio.
 */
@Injectable()
export class ConversacionesService {
  constructor(
    @InjectRepository(Mensaje)
    private readonly mensajes: Repository<Mensaje>,
    @InjectRepository(Equipo)
    private readonly equipos: Repository<Equipo>,
    @InjectRepository(Workshop)
    private readonly ediciones: Repository<Workshop>,
  ) {}

  /** Los últimos mensajes de una conversación, del más antiguo al más nuevo. */
  async listar(
    workshopId: number,
    fkEquipo: number | null,
    usuario: UsuarioAutenticado,
  ): Promise<MensajeConversacion[]> {
    await this.asegurarConversacion(workshopId, fkEquipo, usuario, false);
    const consulta = this.mensajes
      .createQueryBuilder('mensaje')
      .leftJoin('mensaje.autor', 'autor')
      .addSelect(['autor.id', 'autor.nombreApellido', 'autor.rol'])
      .where('mensaje.fkWorkshop = :workshopId', { workshopId });
    if (fkEquipo === null) consulta.andWhere('mensaje.fkEquipo IS NULL');
    else consulta.andWhere('mensaje.fkEquipo = :fkEquipo', { fkEquipo });
    const ultimos = await consulta.orderBy('mensaje.id', 'DESC').take(MENSAJES_POR_LECTURA).getMany();
    return ultimos.reverse().map(publico);
  }

  async publicar(
    workshopId: number,
    texto: string,
    fkEquipo: number | null,
    usuario: UsuarioAutenticado,
  ): Promise<MensajeConversacion> {
    await this.asegurarConversacion(workshopId, fkEquipo, usuario, true);
    const { id } = await this.mensajes.save(this.mensajes.create({
      texto, fkWorkshop: workshopId, fkEquipo, fkAutor: usuario.id,
    }));
    const guardado = await this.mensajes.findOneOrFail({ where: { id }, relations: { autor: true } });
    return publico(guardado);
  }

  /** Quien lo escribió borra el suyo; los ajenos, quienes organizan la edición. */
  async eliminar(id: number, usuario: UsuarioAutenticado): Promise<{ eliminado: boolean }> {
    const mensaje = await this.mensajes.findOne({ where: { id }, relations: { equipo: true } });
    const legible = !!mensaje && puedeEnEdicion(usuario, Accion.ORGANIZACION_VER, mensaje.fkWorkshop) &&
      (mensaje.equipo === null || puedeEnEquipo(usuario, Accion.ORGANIZACION_ESPACIO, mensaje.equipo));
    if (!mensaje || !legible) throw new NotFoundException(`No existe el mensaje ${id}`);

    if (mensaje.fkAutor !== usuario.id && !puedeEnEdicion(usuario, Accion.ORGANIZACION_MODERAR, mensaje.fkWorkshop)) {
      throw new ForbiddenException('Solo puedes borrar tus propios mensajes');
    }
    const { affected } = await this.mensajes.delete(id);
    return { eliminado: (affected ?? 0) > 0 };
  }

  /**
   * La conversación existe para quien es de la organización de la edición
   * (404 si no) y, la de un equipo, si es de esa misma edición. Leer la de un
   * equipo, o escribir en cualquiera, exige además su fila (403).
   */
  private async asegurarConversacion(
    workshopId: number,
    fkEquipo: number | null,
    usuario: UsuarioAutenticado,
    escribir: boolean,
  ): Promise<void> {
    const edicion = await this.ediciones.exists({ where: { id: workshopId } });
    if (!edicion || !puedeEnEdicion(usuario, Accion.ORGANIZACION_VER, workshopId)) {
      throw new NotFoundException('No existe la organización de esa edición');
    }

    if (fkEquipo === null) {
      if (escribir) {
        asegurarEnEdicion(usuario, Accion.ORGANIZACION_CONVERSAR, workshopId, 'la conversación global');
      }
      return;
    }

    const equipo = await this.equipos.findOne({ select: { id: true, fkWorkshop: true }, where: { id: fkEquipo } });
    if (!equipo || equipo.fkWorkshop !== workshopId) {
      throw new NotFoundException(`No existe el equipo ${fkEquipo} en esta edición`);
    }
    asegurarEnEquipo(usuario, Accion.ORGANIZACION_ESPACIO, equipo, 'la conversación de este equipo');
  }
}
