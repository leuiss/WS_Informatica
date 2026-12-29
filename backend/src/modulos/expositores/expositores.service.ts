import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Exposicion } from './entidades/exposicion.entidad';
import { CrearExposicionDto } from './dto/crear-exposicion.dto';
import { ActualizarExposicionDto } from './dto/actualizar-exposicion.dto';
import { Usuario } from '../usuarios/entidades/usuario.entidad';
import { buscarPersonaConRol } from '../usuarios/personas';
import { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';
import { asegurarEdicionDeActividad } from '../../common/rbac/actividades';
import type { ActividadProtegida } from '../../common/rbac/actividades';
import { asegurarEnEdicion, puedeEnEdicion } from '../../common/rbac/alcance';
import { puedeVerPrivadas } from '../../common/rbac/privadas';
import { borrarFicheros, borrarMediosSinUso, rutasDeArchivos } from '../../common/almacenamiento';
import { Accion } from '../../common/enums/accion.enum';
import { Rol } from '../../common/enums/rol.enum';

/** La exposición, vista por el RBAC: a qué edición pertenece y quién la tiene asignada. */
const protegida = (exposicion: Exposicion): ActividadProtegida => ({
  fkWorkshop: exposicion.fkWorkshop,
  asignadoId: exposicion.fkExpositor,
});

@Injectable()
export class ExpositoresService {
  constructor(
    @InjectRepository(Exposicion)
    private readonly repositorio: Repository<Exposicion>,
    @InjectRepository(Usuario)
    private readonly usuarios: Repository<Usuario>,
  ) {}

  /**
   * La exposición con sus documentos.
   *
   * Con `soloVisibles`, las de ediciones privadas no existen para quien no
   * puede verlas, salvo para la persona asignada: así puede afinar la suya
   * antes de que la edición se publique. La condición va en el JOIN y no en un
   * WHERE a propósito: así no la borra el `.where()` de cada consulta.
   */
  private consulta(usuario: UsuarioAutenticado | undefined, soloVisibles: boolean) {
    const consulta = this.repositorio
      .createQueryBuilder('exposicion')
      .leftJoinAndSelect('exposicion.documentos', 'documentos');

    if (!soloVisibles || puedeVerPrivadas(usuario)) return consulta;
    return usuario
      ? consulta.innerJoin(
          'exposicion.workshop',
          'edicion',
          '(edicion.estado = true OR exposicion.fkExpositor = :visor)',
          { visor: usuario.id },
        )
      : consulta.innerJoin('exposicion.workshop', 'edicion', 'edicion.estado = true');
  }

  listarPorWorkshop(workshopId: number, usuario?: UsuarioAutenticado): Promise<Exposicion[]> {
    return this.consulta(usuario, true)
      .where('exposicion.fkWorkshop = :workshopId', { workshopId })
      // En el orden en que se dieron de alta: las exposiciones ya no tienen fecha.
      .orderBy('exposicion.id', 'ASC')
      .getMany();
  }

  listarPropias(usuario: UsuarioAutenticado): Promise<Exposicion[]> {
    return this.consulta(usuario, false)
      .leftJoin('exposicion.workshop', 'edicionPropia')
      .addSelect(['edicionPropia.id', 'edicionPropia.titulo', 'edicionPropia.fecha'])
      .where('exposicion.fkExpositor = :propietario', { propietario: usuario.id })
      .orderBy('edicionPropia.fecha', 'DESC')
      .addOrderBy('exposicion.id', 'ASC')
      .getMany();
  }

  /** Lectura pública: una exposición de una edición privada solo la ve quien puede. */
  obtener(id: number, usuario?: UsuarioAutenticado): Promise<Exposicion> {
    return this.buscar(id, usuario, true);
  }

  private async buscar(
    id: number,
    usuario: UsuarioAutenticado | undefined,
    soloVisibles: boolean,
  ): Promise<Exposicion> {
    const exposicion = await this.consulta(usuario, soloVisibles)
      .where('exposicion.id = :id', { id })
      .getOne();
    if (!exposicion) throw new NotFoundException(`No existe la exposición ${id}`);
    return exposicion;
  }

  /** La crean los organizadores de esa edición; la cuenta asignada es opcional. */
  async crear(datos: CrearExposicionDto, usuario?: UsuarioAutenticado): Promise<Exposicion> {
    asegurarEnEdicion(usuario, Accion.INSTANCIA_MODIFICAR, datos.fkWorkshop, 'esta edición');

    const { id } = await this.repositorio.save(
      this.repositorio.create({
        ...datos,
        fkExpositor: await this.cuentaAsignada(datos.fkExpositor, datos.fkWorkshop),
        etiquetas: datos.etiquetas ?? [],
      }),
    );
    return this.buscar(id, usuario, false);
  }

  /**
   * Los organizadores modifican las exposiciones de su edición; la persona
   * asignada, solo la suya. Asignar o quitar la cuenta es cosa de los
   * organizadores.
   */
  async actualizar(
    id: number,
    datos: ActualizarExposicionDto,
    usuario?: UsuarioAutenticado,
  ): Promise<Exposicion> {
    const exposicion = await this.buscar(id, usuario, false);
    asegurarEdicionDeActividad(
      usuario,
      Accion.EXPOSITOR_MODIFICAR,
      protegida(exposicion),
      'esta exposición',
    );

    // Mover una exposición de edición no se hace desde aquí.
    const { fkWorkshop: _edicion, fkExpositor, ...resto } = datos;
    const cambios: Partial<Exposicion> = { ...resto };

    if (fkExpositor !== undefined && fkExpositor !== exposicion.fkExpositor) {
      // Fila «Asignar un expositor a una exposición»: si la persona asignada
      // pudiera cambiarlo, podría cederla o quedársela.
      if (!puedeEnEdicion(usuario, Accion.EXPOSITOR_ASIGNAR, exposicion.fkWorkshop)) {
        throw new ForbiddenException(
          'Solo los organizadores de esta edición asignan una exposición a una cuenta',
        );
      }
      cambios.fkExpositor = await this.cuentaAsignada(fkExpositor, exposicion.fkWorkshop);
    }

    // `update` y no `save`: con una entidad cargada, TypeORM podría tomar la
    // clave foránea de su relación en vez de la reasignada.
    if (Object.keys(cambios).length) await this.repositorio.update(id, cambios);

    // La foto sustituida, si ya no la usa nadie.
    await borrarMediosSinUso(this.repositorio.manager, [
      'imgExpositor1' in cambios && cambios.imgExpositor1 !== exposicion.imgExpositor1
        ? exposicion.imgExpositor1
        : null,
      'imgExpositor2' in cambios && cambios.imgExpositor2 !== exposicion.imgExpositor2
        ? exposicion.imgExpositor2
        : null,
    ]);

    return this.buscar(id, usuario, false);
  }

  /** Solo la borran los organizadores de su edición (la ruta exige el permiso). */
  async eliminar(id: number, usuario?: UsuarioAutenticado): Promise<{ eliminado: boolean }> {
    const exposicion = await this.buscar(id, usuario, false);
    asegurarEnEdicion(
      usuario,
      Accion.INSTANCIA_MODIFICAR,
      exposicion.fkWorkshop,
      'esta exposición',
    );

    const documentos = await rutasDeArchivos(this.repositorio.manager, { fkExposicion: id });
    const resultado = await this.repositorio.delete(id);
    // La cascada borra las filas de sus documentos, pero no los ficheros.
    await borrarFicheros(documentos);
    await borrarMediosSinUso(this.repositorio.manager, [exposicion.imgExpositor1, exposicion.imgExpositor2]);
    return { eliminado: (resultado.affected ?? 0) > 0 };
  }

  /** `null` = sin asignar; un id tiene que ser una cuenta de expositor de esta edición. */
  private async cuentaAsignada(id: number | null | undefined, fkWorkshop: number): Promise<number | null> {
    if (!id) return null;
    return (await buscarPersonaConRol(this.usuarios, id, Rol.EXPOSITOR, fkWorkshop)).id;
  }
}
