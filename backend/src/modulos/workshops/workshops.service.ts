import {
  BadRequestException, ConflictException, Injectable, NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { Workshop } from './entidades/workshop.entidad';
import { InscripcionWorkshop } from './entidades/inscripcion-workshop.entidad';
import { CrearWorkshopDto } from './dto/crear-workshop.dto';
import { ActualizarWorkshopDto } from './dto/actualizar-workshop.dto';
import { InscribirseWorkshopDto } from './dto/inscribirse-workshop.dto';
import { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';
import { puedeVerPrivadas } from '../../common/rbac/privadas';
import { asegurarEnEdicion } from '../../common/rbac/alcance';
import { Accion } from '../../common/enums/accion.enum';
import {
  borrarFicheros, borrarMediosSinUso, rutasDeArchivos, rutasDeArchivosEquipo,
} from '../../common/almacenamiento';

/** Donde se celebra habitualmente; `lugar` es obligatorio en la tabla. */
const LUGAR_HABITUAL = 'Campus Miraflores · UACh';

/** Código de PostgreSQL para una violación de restricción única. */
const VIOLACION_UNICA = '23505';

/** Código de PostgreSQL para una violación de clave foránea. */
const CLAVE_FORANEA = '23503';

/**
 * Traduce el choque con `workshops_slug_key`.
 *
 * El slug sale del nombre, así que dos ediciones con el mismo nombre chocan.
 * Sin esto la petición terminaba en un 500 «Error interno del servidor», que
 * no dice qué corregir.
 */
function traducirNombreRepetido(error: unknown, nombre?: string): never {
  const fallo = error instanceof QueryFailedError ? (error.driverError as { code?: string; constraint?: string }) : null;
  if (fallo?.code === VIOLACION_UNICA && fallo.constraint === 'workshops_slug_key') {
    throw new ConflictException(
      nombre
        ? `Ya existe una edición llamada «${nombre}». Cambia el nombre: dos ediciones no pueden compartir dirección.`
        : 'Ya existe una edición con ese nombre o esa dirección',
    );
  }
  throw error;
}

@Injectable()
export class WorkshopsService {
  constructor(
    @InjectRepository(Workshop)
    private readonly repositorio: Repository<Workshop>,
    @InjectRepository(InscripcionWorkshop)
    private readonly inscripciones: Repository<InscripcionWorkshop>,
  ) {}

  /** Ediciones visibles al público, de la última a la primera según `ordenVisual`. */
  listarPublicas(): Promise<Workshop[]> {
    return this.repositorio.find({
      where: { estado: true },
      order: { ordenVisual: 'DESC' },
    });
  }

  /** Todas las ediciones — vista de organizador/administrador. */
  listarTodas(): Promise<Workshop[]> {
    return this.repositorio.find({ order: { ordenVisual: 'DESC' } });
  }

  /**
   * Fija el orden de todas las ediciones: `ids` va de la que se muestra primero
   * (la última, con el `ordenVisual` más alto) a la que se muestra al final (la
   * número 1). Tiene que traerlas todas, ni una más ni una menos.
   */
  async ordenar(ids: number[]): Promise<Pick<Workshop, 'id' | 'ordenVisual'>[]> {
    return this.repositorio.manager.transaction(async (manager) => {
      await manager.query('LOCK TABLE "workshops" IN EXCLUSIVE MODE');
      const actuales: { id: number }[] = await manager.query('SELECT "id" FROM "workshops"');
      const existentes = new Set(actuales.map(({ id }) => id));
      if (ids.length !== existentes.size || ids.some((id) => !existentes.has(id))) {
        throw new ConflictException(
          'La lista de ediciones cambió mientras la ordenabas. Recarga la página e inténtalo de nuevo.',
        );
      }

      await manager.query('UPDATE "workshops" SET "orden_visual" = -"orden_visual"');
      const ordenes = ids.map((_, posicion) => ids.length - posicion);
      await manager.query(
        `UPDATE "workshops" AS w SET "orden_visual" = v.orden
         FROM unnest($1::int[], $2::int[]) AS v(id, orden) WHERE w."id" = v.id`,
        [ids, ordenes],
      );
      return ids.map((id, posicion) => ({ id, ordenVisual: ordenes[posicion] }));
    });
  }

  async obtenerPorSlug(slug: string, usuario?: UsuarioAutenticado): Promise<Workshop> {
    const workshop = await this.repositorio.findOne({
      where: { slug },
      relations: ['exposiciones', 'talleres', 'cronograma'],
    });
    // Una edición privada no existe para quien no puede verla: responder 403
    // confirmaría que hay algo preparándose con ese nombre.
    if (!workshop || (!workshop.estado && !puedeVerPrivadas(usuario))) {
      throw new NotFoundException(`No existe la edición «${slug}»`);
    }
    return workshop;
  }

  async obtener(id: number): Promise<Workshop> {
    const workshop = await this.repositorio.findOne({ where: { id } });
    if (!workshop) throw new NotFoundException(`No existe la edición ${id}`);
    return workshop;
  }

  async crear(datos: CrearWorkshopDto): Promise<Workshop> {
    try {
      return await this.repositorio.manager.transaction(async (manager) => {
        await manager.query('LOCK TABLE "workshops" IN EXCLUSIVE MODE');
        const [{ ultimo }]: { ultimo: number }[] = await manager.query(
          'SELECT COALESCE(MAX("orden_visual"), 0)::int AS ultimo FROM "workshops"',
        );
        return manager.save(manager.create(Workshop, {
          ...datos,
          ordenVisual: ultimo + 1,
          // Del nombre como se enseña («Workshop Primavera 2026»): así queda
          // `workshop-primavera-2026`, como las ediciones anteriores.
          slug: datos.slug ?? this.generarSlug(`Workshop ${datos.titulo}`),
          fecha: new Date(datos.fecha),
          lugar: datos.lugar ?? LUGAR_HABITUAL,
          // Una instancia nueva no queda pública inmediatamente (lo avisa su pantalla de alta),
          // así que tampoco releva todavía a la edición que enseña el menú.
          estado: false,
        }));
      });
    } catch (error) {
      traducirNombreRepetido(error, datos.titulo);
    }
  }

  async actualizar(
    id: number,
    datos: ActualizarWorkshopDto,
    usuario?: UsuarioAutenticado,
  ): Promise<Workshop> {
    let resultado: { guardado: Workshop; portadaAnterior: string | null };
    try {
      resultado = await this.repositorio.manager.transaction(async (manager) => {
        const workshop = await manager.findOne(Workshop, {
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });
        if (!workshop) throw new NotFoundException(`No existe la edición ${id}`);
        this.asegurarCampos(id, datos, usuario);

        const portadaAnterior = workshop.imagen;
        const { fecha, ...resto } = datos;
        Object.assign(
          workshop,
          Object.fromEntries(Object.entries(resto).filter(([, valor]) => valor !== undefined)),
        );
        if (fecha) workshop.fecha = new Date(fecha);
        return { guardado: await manager.save(workshop), portadaAnterior };
      });
    } catch (error) {
      traducirNombreRepetido(error, datos.titulo);
    }
    const { guardado, portadaAnterior } = resultado;

    // La portada sustituida, si ya no la usa nadie.
    if (datos.imagen !== undefined && datos.imagen !== portadaAnterior) {
      await borrarMediosSinUso(this.repositorio.manager, [portadaAnterior]);
    }
    return guardado;
  }

  /**
   * Por esta ruta viajan tres filas de la Tabla RBAC v13, y cada campo exige la
   * suya: «Modificar el contenido de un workshop», «Abrir o cerrar las
   * inscripciones» y «Abrir o cerrar las postulaciones». Hoy comparten celda
   * —el organizador, solo en su edición vinculada—, pero son filas distintas y
   * pueden dejar de coincidir.
   */
  private asegurarCampos(id: number, datos: ActualizarWorkshopDto, usuario?: UsuarioAutenticado): void {
    const { inscripcionesAbiertas, postulacionesAbiertas, ...contenido } = datos;
    const soloAperturas = inscripcionesAbiertas !== undefined || postulacionesAbiertas !== undefined;

    // Una petición vacía también exige la fila del contenido: no cambia nada,
    // pero así nadie sin permiso recibe un 200.
    if (Object.keys(contenido).length || !soloAperturas) {
      asegurarEnEdicion(usuario, Accion.INSTANCIA_MODIFICAR, id, 'esta edición');
    }
    if (inscripcionesAbiertas !== undefined) {
      asegurarEnEdicion(usuario, Accion.INSTANCIA_INSCRIPCIONES, id, 'las inscripciones de esta edición');
    }
    if (postulacionesAbiertas !== undefined) {
      asegurarEnEdicion(usuario, Accion.INSTANCIA_POSTULACIONES, id, 'las postulaciones de esta edición');
    }
  }

  /**
   * Inscribe a una persona en la edición, con los datos del formulario. No
   * exige cuenta.
   *
   * Solo con las inscripciones abiertas: con ellas cerradas «Inscribirse», en
   * la cabecera, ya no abre el formulario, pero una ventana abierta desde antes o
   * una petición directa podrían seguir enviando.
   */
  async inscribir(
    id: number,
    datos: InscribirseWorkshopDto,
    usuario?: UsuarioAutenticado,
  ): Promise<InscripcionWorkshop> {
    const edicion = await this.repositorio.findOne({
      where: { id },
      select: { id: true, estado: true, inscripcionesAbiertas: true },
    });
    // Nadie se inscribe en una edición que no puede ver; y una privada no
    // existe para quien no puede verla, como en `obtenerPorSlug`.
    if (!edicion || (!edicion.estado && !puedeVerPrivadas(usuario))) {
      throw new NotFoundException(`No existe la edición ${id}`);
    }
    if (!edicion.inscripcionesAbiertas) {
      throw new BadRequestException('Las inscripciones de esta edición están cerradas');
    }

    try {
      return await this.inscripciones.save(this.inscripciones.create({ ...datos, fkWorkshop: id }));
    } catch (error) {
      // La edición se borró entre la comprobación y el guardado.
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === CLAVE_FORANEA
      ) {
        throw new NotFoundException(`No existe la edición ${id}`);
      }
      throw error;
    }
  }

  /**
   * Todas las ediciones, de la última a la primera según `ordenVisual`, cada
   * una con sus inscripciones, de la última a la primera. De la edición basta
   * lo que la nombra y la ordena.
   */
  listarInscripciones(): Promise<Workshop[]> {
    return this.repositorio.find({
      select: { id: true, titulo: true, fecha: true, estado: true, ordenVisual: true },
      relations: { inscripciones: true },
      order: { ordenVisual: 'DESC', inscripciones: { fechaInscrito: 'DESC' } },
    });
  }

  async eliminarInscripcion(id: number): Promise<{ eliminado: boolean }> {
    const { affected } = await this.inscripciones.delete(id);
    if (!affected) throw new NotFoundException(`No existe la inscripción ${id}`);
    return { eliminado: true };
  }

  async fijarPublicacion(id: number, estado: boolean, usuario?: UsuarioAutenticado): Promise<Workshop> {
    const workshop = await this.obtener(id);
    asegurarEnEdicion(usuario, Accion.INSTANCIA_PUBLICAR, id, 'esta edición');
    workshop.estado = estado;
    return this.repositorio.save(workshop);
  }

  /**
   * Borra la edición y, en cascada, todo lo suyo. Antes recoge las rutas de
   * sus documentos e imágenes —los de sus talleres, sus exposiciones y los
   * equipos de su organización previa incluidos—,
   * porque la cascada borra filas pero deja los ficheros en el disco.
   */
  async eliminar(id: number): Promise<{ eliminado: boolean }> {
    const workshop = await this.repositorio.findOne({
      where: { id },
      relations: ['talleres', 'exposiciones'],
    });
    if (!workshop) throw new NotFoundException(`No existe la edición ${id}`);

    const documentos = await rutasDeArchivos(this.repositorio.manager, [
      { fkWorkshop: id },
      { taller: { fkWorkshop: id } },
      { exposicion: { fkWorkshop: id } },
    ]);
    // Los del espacio de cada equipo de su organización previa, también.
    documentos.push(...await rutasDeArchivosEquipo(this.repositorio.manager, { equipo: { fkWorkshop: id } }));
    const medios = [
      workshop.imagen,
      ...workshop.talleres.flatMap((t) => [t.imgTallerista1, t.imgTallerista2]),
      ...workshop.exposiciones.flatMap((e) => [e.imgExpositor1, e.imgExpositor2]),
    ];

    await this.repositorio.delete(id);
    await borrarFicheros(documentos);
    await borrarMediosSinUso(this.repositorio.manager, medios);
    return { eliminado: true };
  }

  private generarSlug(nombre: string): string {
    return nombre
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  }
}
