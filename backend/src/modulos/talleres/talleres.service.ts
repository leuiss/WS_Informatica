import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { Taller } from './entidades/taller.entidad';
import { InscripcionTaller } from './entidades/inscripcion-taller.entidad';
import { CrearTallerDto } from './dto/crear-taller.dto';
import { ActualizarTallerDto } from './dto/actualizar-taller.dto';
import { InscribirseDto } from './dto/inscribirse.dto';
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

/** Código de PostgreSQL para una violación de restricción única. */
const VIOLACION_UNICA = '23505';

/** El taller, visto por el RBAC: a qué edición pertenece y quién lo tiene asignado. */
const protegido = (taller: Taller): ActividadProtegida => ({
  fkWorkshop: taller.fkWorkshop,
  asignadoId: taller.fkTallerista,
});

@Injectable()
export class TalleresService {
  constructor(
    @InjectRepository(Taller)
    private readonly talleres: Repository<Taller>,
    @InjectRepository(Usuario)
    private readonly usuarios: Repository<Usuario>,
  ) {}

  /**
   * El taller con sus cupos ocupados y sus documentos.
   *
   * Con `soloVisibles`, los de ediciones privadas no existen para quien no
   * puede verlas, salvo para la persona asignada: así puede afinar el suyo
   * antes de que la edición se publique. La condición va en el JOIN y no en un
   * WHERE a propósito: así no la borra el `.where()` de cada consulta.
   */
  private consulta(usuario: UsuarioAutenticado | undefined, soloVisibles: boolean) {
    const consulta = this.talleres
      .createQueryBuilder('taller')
      .leftJoinAndSelect('taller.documentos', 'documentos')
      .loadRelationCountAndMap('taller.inscritos', 'taller.inscripciones');

    if (!soloVisibles || puedeVerPrivadas(usuario)) return consulta;
    return usuario
      ? consulta.innerJoin(
          'taller.workshop',
          'edicion',
          '(edicion.estado = true OR taller.fkTallerista = :visor)',
          { visor: usuario.id },
        )
      : consulta.innerJoin('taller.workshop', 'edicion', 'edicion.estado = true');
  }

  listarPorWorkshop(workshopId: number, usuario?: UsuarioAutenticado): Promise<Taller[]> {
    return this.consulta(usuario, true)
      .where('taller.fkWorkshop = :workshopId', { workshopId })
      // Los que aún están «Por definir» van al final, no delante.
      .orderBy('taller.fecha', 'ASC', 'NULLS LAST')
      .addOrderBy('taller.id', 'ASC')
      .getMany();
  }

  listarPropios(usuario: UsuarioAutenticado): Promise<Taller[]> {
    return this.consulta(usuario, false)
      .leftJoin('taller.workshop', 'edicionPropia')
      .addSelect(['edicionPropia.id', 'edicionPropia.titulo', 'edicionPropia.fecha'])
      .where('taller.fkTallerista = :propietario', { propietario: usuario.id })
      .orderBy('edicionPropia.fecha', 'DESC')
      .addOrderBy('taller.fecha', 'ASC', 'NULLS LAST')
      .addOrderBy('taller.id', 'ASC')
      .getMany();
  }

  /** Lectura pública: un taller de una edición privada solo lo ve quien puede. */
  obtener(id: number, usuario?: UsuarioAutenticado): Promise<Taller> {
    return this.buscar(id, usuario, true);
  }

  private async buscar(
    id: number,
    usuario: UsuarioAutenticado | undefined,
    soloVisibles: boolean,
  ): Promise<Taller> {
    const taller = await this.consulta(usuario, soloVisibles)
      .where('taller.id = :id', { id })
      .getOne();
    if (!taller) throw new NotFoundException(`No existe el taller ${id}`);
    return taller;
  }

  /** Lo crean los organizadores de esa edición; la cuenta asignada es opcional. */
  async crear(datos: CrearTallerDto, usuario?: UsuarioAutenticado): Promise<Taller> {
    asegurarEnEdicion(usuario, Accion.INSTANCIA_MODIFICAR, datos.fkWorkshop, 'esta edición');

    const { id } = await this.talleres.save(
      this.talleres.create({
        ...datos,
        fkTallerista: await this.cuentaAsignada(datos.fkTallerista, datos.fkWorkshop),
        fecha: datos.fecha ? new Date(datos.fecha) : null,
        etiquetas: datos.etiquetas ?? [],
        estado: datos.estado ?? true,
      }),
    );
    return this.buscar(id, usuario, false);
  }

  /**
   * Los organizadores modifican los talleres de su edición; la persona
   * asignada, solo el suyo. Asignar o quitar la cuenta es cosa de los
   * organizadores.
   */
  async actualizar(
    id: number,
    datos: ActualizarTallerDto,
    usuario?: UsuarioAutenticado,
  ): Promise<Taller> {
    const taller = await this.buscar(id, usuario, false);
    asegurarEdicionDeActividad(
      usuario,
      Accion.TALLERISTA_MODIFICAR,
      protegido(taller),
      'este taller',
    );

    // Mover un taller de edición no se hace desde aquí.
    const { fkWorkshop: _edicion, fkTallerista, fecha, ...resto } = datos;
    const cambios: Partial<Taller> = { ...resto };

    // `null` explícito devuelve la fecha a «Por definir»; ausente, no la toca.
    if (fecha !== undefined) cambios.fecha = fecha ? new Date(fecha) : null;

    if (fkTallerista !== undefined && fkTallerista !== taller.fkTallerista) {
      // Fila «Asignar un tallerista a un taller»: si la persona asignada
      // pudiera cambiarlo, podría cederlo o quedárselo.
      if (!puedeEnEdicion(usuario, Accion.TALLERISTA_ASIGNAR, taller.fkWorkshop)) {
        throw new ForbiddenException(
          'Solo los organizadores de esta edición asignan un taller a una cuenta',
        );
      }
      cambios.fkTallerista = await this.cuentaAsignada(fkTallerista, taller.fkWorkshop);
    }

    await this.guardarCambios(id, cambios);

    // La foto sustituida, si ya no la usa nadie.
    await borrarMediosSinUso(this.talleres.manager, [
      'imgTallerista1' in cambios && cambios.imgTallerista1 !== taller.imgTallerista1
        ? taller.imgTallerista1
        : null,
      'imgTallerista2' in cambios && cambios.imgTallerista2 !== taller.imgTallerista2
        ? taller.imgTallerista2
        : null,
    ]);

    return this.buscar(id, usuario, false);
  }

  private guardarCambios(id: number, cambios: Partial<Taller>): Promise<void> {
    return this.talleres.manager.transaction(async (manager) => {
      if (cambios.maxCupos !== undefined) {
        await manager.findOne(Taller, { where: { id }, lock: { mode: 'pessimistic_write' } });
        const inscritos = await manager.count(InscripcionTaller, { where: { fkTaller: id } });
        if (cambios.maxCupos < inscritos) {
          throw new BadRequestException(
            `No se puede bajar el cupo a ${cambios.maxCupos}: ya hay ${inscritos} inscritos.`,
          );
        }
      }
      // `update` y no `save`: con una entidad cargada, TypeORM podría tomar la
      // clave foránea de su relación en vez de la reasignada.
      if (Object.keys(cambios).length) await manager.update(Taller, id, cambios);
    });
  }

  /**
   * Inscribe a alguien en el taller con los datos del formulario. No exige
   * cuenta en la plataforma.
   *
   * El correo de confirmación todavía no se envía; llegará con el servicio
   * de correo del backend.
   */
  async inscribir(
    tallerId: number,
    datos: InscribirseDto,
    usuario?: UsuarioAutenticado,
  ): Promise<InscripcionTaller> {
    // Nadie se inscribe en un taller que no puede ver.
    await this.obtener(tallerId, usuario);

    try {
      // Contar los cupos y guardar la inscripción en la misma transacción, con
      // la fila del taller bloqueada: sin el bloqueo, varias peticiones a la vez
      // contaban el mismo hueco libre y el taller acababa por encima de su cupo.
      return await this.talleres.manager.transaction(async (transaccion) => {
        const taller = await transaccion.findOne(Taller, {
          where: { id: tallerId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!taller) throw new NotFoundException(`No existe el taller ${tallerId}`);
        if (!taller.estado) {
          throw new BadRequestException('Las inscripciones de este taller están cerradas');
        }
        const inscritos = await transaccion.count(InscripcionTaller, { where: { fkTaller: tallerId } });
        if (inscritos >= taller.maxCupos) {
          throw new BadRequestException('El taller ya no tiene cupos disponibles');
        }
        return transaccion.save(
          transaccion.create(InscripcionTaller, {
            nombreApellido: datos.nombreApellido,
            genero: datos.genero,
            edad: datos.edad,
            ocupacion: datos.ocupacion,
            // En minúsculas: la restricción única distingue mayúsculas, y
            // «Ana@uach.cl» y «ana@uach.cl» son la misma persona.
            correo: datos.correo.toLowerCase(),
            fono: datos.fono ?? null,
            cumpleRequisitos: datos.cumpleRequisitos,
            fkTaller: tallerId,
          }),
        );
      });
    } catch (error) {
      // Se traduce el choque con la restricción en vez de consultar antes:
      // dos peticiones simultáneas pasarían las dos esa consulta, la
      // restricción no.
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === VIOLACION_UNICA
      ) {
        throw new ConflictException('Ese correo ya está inscrito en este taller');
      }
      throw error;
    }
  }

  /**
   * Quién se inscribió en el taller, de la última inscripción a la primera:
   * «Ver inscripciones al taller» de la Tabla RBAC v13. La persona asignada ve
   * las del suyo; el organizador, las de los talleres de su edición; el
   * administrador, las de cualquier taller, también de una edición privada.
   */
  async inscripciones(tallerId: number, usuario?: UsuarioAutenticado): Promise<InscripcionTaller[]> {
    const taller = await this.buscar(tallerId, usuario, false);
    asegurarEdicionDeActividad(
      usuario,
      Accion.TALLERISTA_INSCRIPCIONES,
      protegido(taller),
      'las inscripciones de este taller',
    );
    return this.talleres.manager.find(InscripcionTaller, {
      where: { fkTaller: tallerId },
      order: { fechaInscrito: 'DESC', id: 'DESC' },
    });
  }

  async eliminarInscripcion(id: number): Promise<{ eliminado: boolean }> {
    const { affected } = await this.talleres.manager.delete(InscripcionTaller, id);
    if (!affected) throw new NotFoundException(`No existe la inscripción ${id}`);
    return { eliminado: true };
  }

  /** Solo lo borran los organizadores de su edición (la ruta exige el permiso). */
  async eliminar(id: number, usuario?: UsuarioAutenticado): Promise<{ eliminado: boolean }> {
    const taller = await this.buscar(id, usuario, false);
    asegurarEnEdicion(usuario, Accion.INSTANCIA_MODIFICAR, taller.fkWorkshop, 'este taller');

    const documentos = await rutasDeArchivos(this.talleres.manager, { fkTaller: id });
    const resultado = await this.talleres.delete(id);
    // La cascada borra las filas de sus adjuntos, pero no los ficheros.
    await borrarFicheros(documentos);
    await borrarMediosSinUso(this.talleres.manager, [taller.imgTallerista1, taller.imgTallerista2]);
    return { eliminado: (resultado.affected ?? 0) > 0 };
  }

  /** `null` = sin asignar; un id tiene que ser una cuenta de tallerista de esta edición. */
  private async cuentaAsignada(id: number | null | undefined, fkWorkshop: number): Promise<number | null> {
    if (!id) return null;
    return (await buscarPersonaConRol(this.usuarios, id, Rol.TALLERISTA, fkWorkshop)).id;
  }
}
