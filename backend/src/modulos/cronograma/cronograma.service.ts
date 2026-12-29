import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EventoCronograma } from './entidades/evento-cronograma.entidad';
import { CrearEventoDto } from './dto/crear-evento.dto';
import { ActualizarEventoDto } from './dto/actualizar-evento.dto';
import { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';
import { puedeVerPrivadas } from '../../common/rbac/privadas';
import { asegurarEnEdicion } from '../../common/rbac/alcance';
import { Accion } from '../../common/enums/accion.enum';

@Injectable()
export class CronogramaService {
  constructor(
    @InjectRepository(EventoCronograma)
    private readonly repositorio: Repository<EventoCronograma>,
  ) {}

  /** El programa de una edición privada solo lo ve quien puede verla. */
  listarPorWorkshop(workshopId: number, usuario?: UsuarioAutenticado): Promise<EventoCronograma[]> {
    return this.repositorio.find({
      where: {
        fkWorkshop: workshopId,
        ...(puedeVerPrivadas(usuario) ? {} : { workshop: { estado: true } }),
      },
      order: { orden: 'ASC', hora: 'ASC' },
    });
  }

  // El programa es parte de «los elementos del workshop»: el organizador solo
  // toca el de la edición a la que está vinculado.
  async crear(datos: CrearEventoDto, usuario?: UsuarioAutenticado): Promise<EventoCronograma> {
    asegurarEnEdicion(usuario, Accion.INSTANCIA_MODIFICAR, datos.fkWorkshop, 'esta edición');

    // `orden` es obligatorio en la tabla; sin él, el evento va al final.
    const orden = datos.orden ?? (await this.siguienteOrden(datos.fkWorkshop));
    return this.repositorio.save(this.repositorio.create({ ...datos, orden }));
  }

  async actualizar(
    id: number,
    datos: ActualizarEventoDto,
    usuario?: UsuarioAutenticado,
  ): Promise<EventoCronograma> {
    const evento = await this.obtener(id);
    asegurarEnEdicion(usuario, Accion.INSTANCIA_MODIFICAR, evento.fkWorkshop, 'este evento');
    Object.assign(evento, datos);
    return this.repositorio.save(evento);
  }

  async eliminar(id: number, usuario?: UsuarioAutenticado): Promise<{ eliminado: boolean }> {
    const evento = await this.obtener(id);
    asegurarEnEdicion(usuario, Accion.INSTANCIA_MODIFICAR, evento.fkWorkshop, 'este evento');

    const resultado = await this.repositorio.delete(id);
    return { eliminado: (resultado.affected ?? 0) > 0 };
  }

  private async obtener(id: number): Promise<EventoCronograma> {
    const evento = await this.repositorio.findOne({ where: { id } });
    if (!evento) throw new NotFoundException(`No existe el evento ${id}`);
    return evento;
  }

  private async siguienteOrden(workshopId: number): Promise<number> {
    const { maximo } = (await this.repositorio
      .createQueryBuilder('evento')
      .select('MAX(evento.orden)', 'maximo')
      .where('evento.fkWorkshop = :workshopId', { workshopId })
      .getRawOne<{ maximo: number | null }>()) ?? { maximo: null };
    return maximo === null ? 0 : Number(maximo) + 1;
  }
}
