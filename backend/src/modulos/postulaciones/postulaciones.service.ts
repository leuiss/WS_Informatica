import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { EstadoPostulacion, Postulacion } from './entidades/postulacion.entidad';
import { Workshop } from '../workshops/entidades/workshop.entidad';
import { CrearPostulacionDto } from './dto/crear-postulacion.dto';
import { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';
import { Accion } from '../../common/enums/accion.enum';
import { asegurarEnEdicion } from '../../common/rbac/alcance';
import { puedeVerPrivadas } from '../../common/rbac/privadas';

/** Código de PostgreSQL para una violación de clave foránea. */
const CLAVE_FORANEA = '23503';

@Injectable()
export class PostulacionesService {
  constructor(
    @InjectRepository(Postulacion)
    private readonly repositorio: Repository<Postulacion>,
    @InjectRepository(Workshop)
    private readonly ediciones: Repository<Workshop>,
  ) {}

  /**
   * Guarda una propuesta del formulario público.
   *
   * Nace «pendiente» (nota 2 de la Tabla RBAC v13) y el estado no se toma del
   * cuerpo: quien postula no decide si se acepta. Solo la recibe una edición
   * con las postulaciones abiertas: el formulario ya no se ofrece si están
   * cerradas, pero su dirección o una pestaña abierta desde antes podrían
   * seguir enviando.
   */
  async crear(datos: CrearPostulacionDto, usuario?: UsuarioAutenticado): Promise<Postulacion> {
    const edicion = await this.ediciones.findOne({
      where: { id: datos.fkWorkshop },
      select: { id: true, estado: true, postulacionesAbiertas: true },
    });
    if (!edicion || !this.anunciable(edicion, usuario)) {
      throw new NotFoundException('La edición indicada no existe');
    }
    if (!edicion.postulacionesAbiertas) {
      throw new BadRequestException('Las postulaciones de esta edición están cerradas');
    }

    try {
      return await this.repositorio.save(
        this.repositorio.create({ ...datos, estado: EstadoPostulacion.PENDIENTE }),
      );
    } catch (error) {
      // La edición se borró entre la comprobación y el guardado.
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === CLAVE_FORANEA
      ) {
        throw new BadRequestException('La edición indicada no existe');
      }
      throw error;
    }
  }

  async convocatoria(
    usuario?: UsuarioAutenticado,
  ): Promise<Pick<Workshop, 'id' | 'titulo' | 'postulacionesAbiertas'> | null> {
    const [edicion] = await this.ediciones.find({
      select: { id: true, titulo: true, estado: true, postulacionesAbiertas: true },
      order: { ordenVisual: 'DESC' },
      take: 1,
    });
    if (!edicion || !this.anunciable(edicion, usuario)) return null;
    return { id: edicion.id, titulo: edicion.titulo, postulacionesAbiertas: edicion.postulacionesAbiertas };
  }

  private anunciable(
    edicion: Pick<Workshop, 'estado' | 'postulacionesAbiertas'>,
    usuario?: UsuarioAutenticado,
  ): boolean {
    return edicion.estado || edicion.postulacionesAbiertas || puedeVerPrivadas(usuario);
  }

  /**
   * Todas las postulaciones, de todas las ediciones.
   *
   * Fila «Ver todas las postulaciones ingresadas» de la Tabla RBAC v13: el
   * organizador las ve todas, no solo las de su edición vinculada. Aceptarlas
   * o rechazarlas sí se limita a la suya (`decidir`), y el frontend solo le
   * enseña esos botones en las que puede decidir.
   */
  listar(workshopId?: number): Promise<Postulacion[]> {
    const consulta = this.repositorio
      .createQueryBuilder('postulacion')
      .leftJoin('postulacion.workshop', 'edicion')
      .addSelect(['edicion.id', 'edicion.titulo', 'edicion.fecha', 'edicion.ordenVisual'])
      .orderBy('postulacion.fechaCreado', 'DESC');

    if (workshopId) {
      consulta.andWhere('postulacion.fkWorkshop = :workshopId', { workshopId });
    }

    return consulta.getMany();
  }

  async eliminar(id: number): Promise<{ eliminado: boolean }> {
    const { affected } = await this.repositorio.delete(id);
    if (!affected) throw new NotFoundException(`No existe la postulación ${id}`);
    return { eliminado: true };
  }

  /** «Aceptar o Rechazar», solo sobre las de la edición que alcanza. */
  async decidir(
    id: number,
    estado: EstadoPostulacion,
    usuario: UsuarioAutenticado,
  ): Promise<Postulacion> {
    const postulacion = await this.repositorio.findOne({ where: { id } });
    if (!postulacion) throw new NotFoundException(`No existe la postulación ${id}`);

    asegurarEnEdicion(
      usuario,
      Accion.POSTULACIONES_GESTIONAR,
      postulacion.fkWorkshop,
      'esta postulación',
    );

    postulacion.estado = estado;
    return this.repositorio.save(postulacion);
  }
}
