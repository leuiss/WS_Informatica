import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Not, Repository } from 'typeorm';
import { Equipo, MAXIMO_EQUIPOS } from './entidades/equipo.entidad';
import { EstadoTarea, Tarea } from './entidades/tarea.entidad';
import { Hito, MAXIMO_HITOS } from './entidades/hito.entidad';
import { CrearEquipoDto } from './dto/crear-equipo.dto';
import { ActualizarEquipoDto } from './dto/actualizar-equipo.dto';
import { CrearTareaDto } from './dto/crear-tarea.dto';
import { ActualizarTareaDto } from './dto/actualizar-tarea.dto';
import { AvanzarTareaDto } from './dto/avanzar-tarea.dto';
import { CrearHitoDto } from './dto/crear-hito.dto';
import { ActualizarHitoDto } from './dto/actualizar-hito.dto';
import { Usuario } from '../usuarios/entidades/usuario.entidad';
import { Workshop } from '../workshops/entidades/workshop.entidad';
import { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';
import { Accion } from '../../common/enums/accion.enum';
import { Rol } from '../../common/enums/rol.enum';
import { borrarFicheros, rutasDeArchivosEquipo } from '../../common/almacenamiento';
import {
  asegurarEnEdicion, asegurarEnEquipo, puedeEnEdicion, puedeEnEquipo,
} from '../../common/rbac/alcance';

/**
 * Lo que toda la organización ve de una tarea de otro equipo: título, estado y
 * plazo, y a qué hito contribuye, que es lo que hace falta para el progreso de
 * los hitos, comunes a todos.
 */
export interface TareaResumida {
  id: number;
  titulo: string;
  estado: EstadoTarea;
  plazo: string;
  fkHito: number | null;
}

/** Lo que ven además el propio equipo y quienes lo gestionan. */
export interface TareaDetallada extends TareaResumida {
  descripcion: string | null;
  fkResponsable: number | null;
  fechaCompletada: Date | null;
}

export interface Integrante {
  id: number;
  nombreApellido: string;
  estado: boolean;
}

export interface EquipoTablero {
  id: number;
  nombre: string;
  descripcion: string | null;
  /** Cuántos colaboradores lo forman: lo ve toda la organización. */
  miembros: number;
  /** Quiénes: solo con «Entrar al espacio de un equipo». */
  integrantes?: Integrante[];
  tareas: (TareaResumida | TareaDetallada)[];
}

export interface ColaboradorDeEdicion extends Integrante {
  fkEquipo: number | null;
}

export interface TableroOrganizacion {
  edicion: Pick<Workshop, 'id' | 'titulo' | 'fecha'>;
  /** Los plazos comunes, del más cercano al más lejano: los ve toda la organización. */
  hitos: Pick<Hito, 'id' | 'titulo' | 'descripcion' | 'fecha'>[];
  equipos: EquipoTablero[];
  /** Los colaboradores de la edición, con su equipo: solo para quien los asigna. */
  colaboradores?: ColaboradorDeEdicion[];
}

const SIN_ORGANIZACION = 'No existe la organización de esa edición';

/**
 * Con qué se compara si dos equipos se llaman igual: sin los espacios de los
 * extremos, sin distinguir mayúsculas y con las tildes escritas siempre igual.
 */
function claveDeNombre(nombre: string): string {
  return nombre.normalize('NFC').trim().toLocaleLowerCase('es');
}

function resumida({ id, titulo, estado, plazo, fkHito }: Tarea): TareaResumida {
  return { id, titulo, estado, plazo, fkHito };
}

/** El mismo día movido `dias` días: «2026-10-01» + 365 → «2027-10-01». */
function moverDia(dia: string, dias: number): string {
  const [anio, mes, numero] = dia.split('-').map(Number);
  const fecha = new Date(Date.UTC(anio, mes - 1, numero + dias));
  return fecha.toISOString().slice(0, 10);
}

function detallada(tarea: Tarea): TareaDetallada {
  return {
    ...resumida(tarea),
    descripcion: tarea.descripcion,
    fkResponsable: tarea.fkResponsable,
    fechaCompletada: tarea.fechaCompletada,
  };
}

/**
 * La organización previa de cada edición: sus equipos, quiénes los forman y
 * las tareas de cada uno.
 *
 * Todo lo de una edición solo existe para quien es de su organización
 * («Ver el tablero de la organización»): los colaboradores y los organizadores
 * vinculados a ella, y el administrador. Para los demás responde 404, como una
 * edición privada. Dentro, cada acción exige su fila de la Tabla RBAC v13
 * (403): un colaborador ve el progreso de todos los equipos, pero solo entra
 * en el suyo, y los equipos y las tareas los definen los organizadores.
 */
@Injectable()
export class OrganizacionService {
  constructor(
    @InjectRepository(Equipo)
    private readonly equipos: Repository<Equipo>,
    @InjectRepository(Tarea)
    private readonly tareas: Repository<Tarea>,
    @InjectRepository(Hito)
    private readonly hitos: Repository<Hito>,
    @InjectRepository(Usuario)
    private readonly usuarios: Repository<Usuario>,
    @InjectRepository(Workshop)
    private readonly ediciones: Repository<Workshop>,
  ) {}

  // ─── Tablero ──────────────────────────────────────────────────────────

  /**
   * Los equipos de la edición con sus tareas. Del equipo propio —o de todos,
   * para quien los gestiona— llega el detalle: quiénes lo forman y la
   * descripción y el responsable de cada tarea; de los demás, título, estado y
   * plazo, que es lo que hace falta para seguir su progreso.
   */
  async tablero(workshopId: number, usuario: UsuarioAutenticado): Promise<TableroOrganizacion> {
    const edicion = await this.ediciones.findOne({
      select: { id: true, titulo: true, fecha: true },
      where: { id: workshopId },
    });
    if (!edicion || !puedeEnEdicion(usuario, Accion.ORGANIZACION_VER, workshopId)) {
      throw new NotFoundException(SIN_ORGANIZACION);
    }

    const equipos = await this.equipos.find({ where: { fkWorkshop: workshopId }, order: { id: 'ASC' } });
    const [tareas, colaboradores, hitos] = await Promise.all([
      equipos.length
        ? this.tareas.find({
            where: { fkEquipo: In(equipos.map((equipo) => equipo.id)) },
            order: { plazo: 'ASC', id: 'ASC' },
          })
        : Promise.resolve([] as Tarea[]),
      this.usuarios.find({
        select: { id: true, nombreApellido: true, estado: true, fkEquipo: true },
        where: { rol: Rol.COLABORADOR, fkWorkshop: workshopId },
        order: { nombreApellido: 'ASC', id: 'ASC' },
      }),
      this.hitos.find({
        select: { id: true, titulo: true, descripcion: true, fecha: true },
        where: { fkWorkshop: workshopId },
        order: { fecha: 'ASC', id: 'ASC' },
      }),
    ]);

    return {
      edicion,
      hitos,
      equipos: equipos.map((equipo) => {
        const integrantes = colaboradores
          .filter((colaborador) => colaborador.fkEquipo === equipo.id)
          .map(({ id, nombreApellido, estado }) => ({ id, nombreApellido, estado }));
        const espacio = puedeEnEquipo(usuario, Accion.ORGANIZACION_ESPACIO, equipo);
        return {
          id: equipo.id,
          nombre: equipo.nombre,
          descripcion: equipo.descripcion,
          miembros: integrantes.length,
          ...(espacio ? { integrantes } : {}),
          tareas: tareas.filter((tarea) => tarea.fkEquipo === equipo.id).map(espacio ? detallada : resumida),
        };
      }),
      ...(puedeEnEdicion(usuario, Accion.ORGANIZACION_EQUIPOS, workshopId)
        ? {
            colaboradores: colaboradores.map(({ id, nombreApellido, estado, fkEquipo }) => ({
              id, nombreApellido, estado, fkEquipo,
            })),
          }
        : {}),
    };
  }

  // ─── Equipos ──────────────────────────────────────────────────────────

  async crearEquipo(datos: CrearEquipoDto, usuario: UsuarioAutenticado): Promise<Equipo> {
    if (!puedeEnEdicion(usuario, Accion.ORGANIZACION_EQUIPOS, datos.fkWorkshop)) {
      throw new NotFoundException(SIN_ORGANIZACION);
    }

    return this.equipos.manager.transaction(async (manager) => {
      // Con la edición bloqueada, como el tope de organizadores: dos equipos
      // creados a la vez no pasan juntos el tope ni repiten el nombre.
      const edicion = await manager.findOne(Workshop, {
        select: { id: true },
        where: { id: datos.fkWorkshop },
        lock: { mode: 'pessimistic_write' },
      });
      if (!edicion) throw new NotFoundException(SIN_ORGANIZACION);

      const existentes = await manager.find(Equipo, {
        select: { id: true, nombre: true },
        where: { fkWorkshop: datos.fkWorkshop },
      });
      if (existentes.length >= MAXIMO_EQUIPOS) {
        throw new ConflictException(
          `La organización de esta edición ya tiene ${MAXIMO_EQUIPOS} equipos, el máximo: borra alguno antes de crear otro.`,
        );
      }
      this.asegurarNombreLibre(existentes, datos.nombre);

      return manager.save(manager.create(Equipo, {
        nombre: datos.nombre,
        descripcion: datos.descripcion ?? null,
        fkWorkshop: datos.fkWorkshop,
      }));
    });
  }

  async actualizarEquipo(id: number, datos: ActualizarEquipoDto, usuario: UsuarioAutenticado): Promise<Equipo> {
    const equipo = await this.equipoAlcanzable(id, usuario, Accion.ORGANIZACION_EQUIPOS);

    // Lo que no llega en la petición queda `undefined` y no se toca; un nombre
    // `null` pasa la validación (es opcional), pero un equipo no se queda sin él.
    const { nombre, descripcion } = datos as { nombre?: string | null; descripcion?: string | null };
    if (nombre === null) throw new BadRequestException('El nombre del equipo es obligatorio');

    const cambios: Partial<Equipo> = {};
    if (nombre !== undefined) cambios.nombre = nombre;
    if (descripcion !== undefined) cambios.descripcion = descripcion;
    if (!Object.keys(cambios).length) return equipo;

    return this.equipos.manager.transaction(async (manager) => {
      if (cambios.nombre !== undefined) {
        await manager.findOne(Workshop, {
          select: { id: true },
          where: { id: equipo.fkWorkshop },
          lock: { mode: 'pessimistic_write' },
        });
        const otros = await manager.find(Equipo, {
          select: { id: true, nombre: true },
          where: { fkWorkshop: equipo.fkWorkshop, id: Not(id) },
        });
        this.asegurarNombreLibre(otros, cambios.nombre);
      }
      await manager.update(Equipo, id, cambios);
      return manager.findOneByOrFail(Equipo, { id });
    });
  }

  /**
   * Sus tareas, mensajes y archivos caen con él (`CASCADE`) y sus colaboradores
   * quedan sin equipo (`SET NULL`). Las rutas de los archivos se recogen antes:
   * la cascada borra las filas, pero no los ficheros.
   */
  async eliminarEquipo(id: number, usuario: UsuarioAutenticado): Promise<{ eliminado: boolean }> {
    await this.equipoAlcanzable(id, usuario, Accion.ORGANIZACION_EQUIPOS);
    const ficheros = await rutasDeArchivosEquipo(this.equipos.manager, { fkEquipo: id });
    const { affected } = await this.equipos.delete(id);
    await borrarFicheros(ficheros);
    return { eliminado: (affected ?? 0) > 0 };
  }

  /**
   * Pone a un colaborador en un equipo de la organización de su edición, o lo
   * saca del suyo con `null`. Está en uno solo a la vez: pasar a otro lo saca
   * del anterior, y ahí deja de ser responsable de sus tareas, que ya no ve.
   */
  async asignar(
    usuarioId: number,
    fkEquipo: number | null,
    solicitante: UsuarioAutenticado,
  ): Promise<Pick<Usuario, 'id' | 'fkEquipo'>> {
    const persona = await this.usuarios.findOne({ where: { id: usuarioId } });
    if (!persona) throw new NotFoundException(`No existe la cuenta ${usuarioId}`);
    asegurarEnEdicion(solicitante, Accion.ORGANIZACION_EQUIPOS, persona.fkWorkshop, 'esta cuenta');

    if (persona.rol !== Rol.COLABORADOR) {
      throw new BadRequestException(
        `${persona.nombreApellido} no es colaborador: los equipos se forman solo con colaboradores.`,
      );
    }
    // Solo le llega al administrador: un organizador ya se quedó en la comprobación de arriba.
    if (persona.fkWorkshop === null) {
      throw new BadRequestException(
        `${persona.nombreApellido} no está vinculado a ninguna edición: vincúlalo en Usuarios antes de asignarle un equipo.`,
      );
    }
    if (fkEquipo === persona.fkEquipo) return { id: persona.id, fkEquipo };

    if (fkEquipo !== null) {
      const equipo = await this.equipos.findOne({ select: { id: true, fkWorkshop: true }, where: { id: fkEquipo } });
      if (!equipo || equipo.fkWorkshop !== persona.fkWorkshop) {
        throw new BadRequestException(
          `Ese equipo no es de la organización de la edición de ${persona.nombreApellido}`,
        );
      }
    }

    const anterior = persona.fkEquipo;
    await this.usuarios.manager.transaction(async (manager) => {
      await manager.update(Usuario, persona.id, { fkEquipo });
      if (anterior !== null) {
        await manager.update(Tarea, { fkEquipo: anterior, fkResponsable: persona.id }, { fkResponsable: null });
      }
    });
    return { id: persona.id, fkEquipo };
  }

  // ─── Tareas ───────────────────────────────────────────────────────────

  async crearTarea(datos: CrearTareaDto, usuario: UsuarioAutenticado): Promise<Tarea> {
    const equipo = await this.equipoAlcanzable(datos.fkEquipo, usuario, Accion.ORGANIZACION_TAREAS_DEFINIR);
    const fkHito = datos.fkHito ?? null;
    if (fkHito !== null) await this.asegurarHitoDe(fkHito, equipo.fkWorkshop);
    const { id } = await this.tareas.save(this.tareas.create({
      titulo: datos.titulo,
      descripcion: datos.descripcion ?? null,
      plazo: datos.plazo,
      estado: 'pendiente',
      fechaCompletada: null,
      fkEquipo: equipo.id,
      fkHito,
    }));
    return this.tareas.findOneByOrFail({ id });
  }

  /**
   * Lo que la define: título, descripción, plazo y el hito al que contribuye.
   * El estado y el responsable van por `avanzarTarea`.
   */
  async actualizarTarea(id: number, datos: ActualizarTareaDto, usuario: UsuarioAutenticado): Promise<Tarea> {
    const tarea = await this.tareaAlcanzable(id, usuario, Accion.ORGANIZACION_TAREAS_DEFINIR);

    const { titulo, descripcion, plazo, fkHito } = datos as {
      titulo?: string | null; descripcion?: string | null; plazo?: string | null; fkHito?: number | null;
    };
    if (titulo === null || plazo === null) {
      throw new BadRequestException('El título y el plazo de una tarea son obligatorios');
    }

    const cambios: Partial<Tarea> = {};
    if (titulo !== undefined) cambios.titulo = titulo;
    if (descripcion !== undefined) cambios.descripcion = descripcion;
    if (plazo !== undefined) cambios.plazo = plazo;
    if (fkHito !== undefined && fkHito !== tarea.fkHito) {
      if (fkHito !== null) await this.asegurarHitoDe(fkHito, tarea.equipo.fkWorkshop);
      cambios.fkHito = fkHito;
    }
    if (Object.keys(cambios).length) await this.tareas.update(id, cambios);
    return this.tareas.findOneByOrFail({ id });
  }

  /**
   * Su estado y su responsable: lo que hacen los colaboradores del equipo con
   * las tareas que les definieron. Completarla guarda cuándo; reabrirla lo borra.
   */
  async avanzarTarea(id: number, datos: AvanzarTareaDto, usuario: UsuarioAutenticado): Promise<Tarea> {
    const tarea = await this.tareaAlcanzable(id, usuario, Accion.ORGANIZACION_TAREAS_AVANZAR);

    const { estado, fkResponsable } = datos;
    if (estado === undefined && fkResponsable === undefined) {
      throw new BadRequestException('Indica el estado de la tarea o su responsable');
    }

    const cambios: Partial<Tarea> = {};
    if (estado !== undefined && estado !== tarea.estado) {
      cambios.estado = estado;
      cambios.fechaCompletada = estado === 'completada' ? new Date() : null;
    }
    if (fkResponsable !== undefined && fkResponsable !== tarea.fkResponsable) {
      if (fkResponsable !== null) {
        const integrante = await this.usuarios.findOne({
          select: { id: true, fkEquipo: true },
          where: { id: fkResponsable },
        });
        if (!integrante || integrante.fkEquipo !== tarea.fkEquipo) {
          throw new BadRequestException('El responsable tiene que ser un colaborador de este equipo');
        }
      }
      cambios.fkResponsable = fkResponsable;
    }

    if (Object.keys(cambios).length) await this.tareas.update(id, cambios);
    return this.tareas.findOneByOrFail({ id });
  }

  async eliminarTarea(id: number, usuario: UsuarioAutenticado): Promise<{ eliminado: boolean }> {
    await this.tareaAlcanzable(id, usuario, Accion.ORGANIZACION_TAREAS_DEFINIR);
    const { affected } = await this.tareas.delete(id);
    return { eliminado: (affected ?? 0) > 0 };
  }

  // ─── Hitos ────────────────────────────────────────────────────────────

  async crearHito(datos: CrearHitoDto, usuario: UsuarioAutenticado): Promise<Hito> {
    if (!puedeEnEdicion(usuario, Accion.ORGANIZACION_HITOS, datos.fkWorkshop)) {
      throw new NotFoundException(SIN_ORGANIZACION);
    }

    return this.hitos.manager.transaction(async (manager) => {
      // Con la edición bloqueada, como los equipos: dos hitos creados a la vez no pasan juntos el tope.
      const edicion = await manager.findOne(Workshop, {
        select: { id: true },
        where: { id: datos.fkWorkshop },
        lock: { mode: 'pessimistic_write' },
      });
      if (!edicion) throw new NotFoundException(SIN_ORGANIZACION);
      if (await manager.count(Hito, { where: { fkWorkshop: datos.fkWorkshop } }) >= MAXIMO_HITOS) {
        throw new ConflictException(
          `La organización de esta edición ya tiene ${MAXIMO_HITOS} hitos, el máximo: borra alguno antes de crear otro.`,
        );
      }
      return manager.save(manager.create(Hito, {
        titulo: datos.titulo,
        descripcion: datos.descripcion ?? null,
        fecha: datos.fecha,
        fkWorkshop: datos.fkWorkshop,
      }));
    });
  }

  async actualizarHito(id: number, datos: ActualizarHitoDto, usuario: UsuarioAutenticado): Promise<Hito> {
    const hito = await this.hitoAlcanzable(id, usuario);

    const { titulo, descripcion, fecha } = datos as {
      titulo?: string | null; descripcion?: string | null; fecha?: string | null;
    };
    if (titulo === null || fecha === null) {
      throw new BadRequestException('El título y la fecha de un hito son obligatorios');
    }

    const cambios: Partial<Hito> = {};
    if (titulo !== undefined) cambios.titulo = titulo;
    if (descripcion !== undefined) cambios.descripcion = descripcion;
    if (fecha !== undefined) cambios.fecha = fecha;
    if (!Object.keys(cambios).length) return hito;
    await this.hitos.update(id, cambios);
    return this.hitos.findOneByOrFail({ id });
  }

  /** Sus tareas no se borran: dejan de apuntar a él (`SET NULL`). */
  async eliminarHito(id: number, usuario: UsuarioAutenticado): Promise<{ eliminado: boolean }> {
    await this.hitoAlcanzable(id, usuario);
    const { affected } = await this.hitos.delete(id);
    return { eliminado: (affected ?? 0) > 0 };
  }

  // ─── Copia de otra edición ────────────────────────────────────────────

  /**
   * Copia en una organización vacía los equipos, sus tareas y los hitos de
   * otra edición: así la de cada año empieza con la del anterior. Las fechas
   * se mueven tanto como se movió el día del evento, para que cada plazo
   * quede a la misma distancia de él. No se copian los colaboradores, ni el
   * avance (todas nacen pendientes y sin responsable).
   */
  async copiar(
    workshopId: number,
    desde: number,
    usuario: UsuarioAutenticado,
  ): Promise<{ equipos: number; tareas: number; hitos: number }> {
    if (
      !puedeEnEdicion(usuario, Accion.ORGANIZACION_EQUIPOS, workshopId) ||
      !puedeEnEdicion(usuario, Accion.ORGANIZACION_HITOS, workshopId)
    ) {
      throw new NotFoundException(SIN_ORGANIZACION);
    }
    if (desde === workshopId) throw new BadRequestException('Elige otra edición de la que copiar');

    return this.equipos.manager.transaction(async (manager) => {
      const destino = await manager.findOne(Workshop, {
        select: { id: true, fecha: true },
        where: { id: workshopId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!destino) throw new NotFoundException(SIN_ORGANIZACION);
      const origen = await manager.findOne(Workshop, { select: { id: true, fecha: true }, where: { id: desde } });
      if (!origen) throw new NotFoundException('No existe la edición de la que quieres copiar');

      const ocupada = await manager.count(Equipo, { where: { fkWorkshop: workshopId } }) +
        await manager.count(Hito, { where: { fkWorkshop: workshopId } });
      if (ocupada) {
        throw new ConflictException(
          'Esta edición ya tiene equipos o hitos: la organización de otra edición solo se copia en una vacía.',
        );
      }

      const equiposOrigen = await manager.find(Equipo, { where: { fkWorkshop: desde }, order: { id: 'ASC' } });
      if (!equiposOrigen.length) throw new BadRequestException('Esa edición no tiene equipos que copiar');
      const [hitosOrigen, tareasOrigen] = await Promise.all([
        manager.find(Hito, { where: { fkWorkshop: desde }, order: { id: 'ASC' } }),
        manager.find(Tarea, { where: { fkEquipo: In(equiposOrigen.map((e) => e.id)) }, order: { id: 'ASC' } }),
      ]);

      // Días entre un evento y otro, según el día de cada uno en hora de Chile.
      const [{ dias }]: { dias: number }[] = await manager.query(
        'SELECT ($1::timestamp::date - $2::timestamp::date)::int AS dias',
        [destino.fecha, origen.fecha],
      );

      const hitoNuevo = new Map<number, number>();
      for (const hito of hitosOrigen) {
        const copia = await manager.save(manager.create(Hito, {
          titulo: hito.titulo, descripcion: hito.descripcion, fecha: moverDia(hito.fecha, dias), fkWorkshop: workshopId,
        }));
        hitoNuevo.set(hito.id, copia.id);
      }
      for (const equipo of equiposOrigen) {
        const copia = await manager.save(manager.create(Equipo, {
          nombre: equipo.nombre, descripcion: equipo.descripcion, fkWorkshop: workshopId,
        }));
        const suyas = tareasOrigen.filter((tarea) => tarea.fkEquipo === equipo.id).map((tarea) => manager.create(Tarea, {
          titulo: tarea.titulo,
          descripcion: tarea.descripcion,
          plazo: moverDia(tarea.plazo, dias),
          estado: 'pendiente',
          fechaCompletada: null,
          fkEquipo: copia.id,
          fkHito: tarea.fkHito === null ? null : hitoNuevo.get(tarea.fkHito) ?? null,
        }));
        if (suyas.length) await manager.save(suyas);
      }
      return { equipos: equiposOrigen.length, tareas: tareasOrigen.length, hitos: hitosOrigen.length };
    });
  }

  // ─── Internos ─────────────────────────────────────────────────────────

  /**
   * El equipo, si quien pregunta es de la organización de su edición; si no,
   * no existe (404). Además exige `accion` sobre él (403): un colaborador ve
   * los demás equipos de su edición, pero no entra en ellos.
   */
  private async equipoAlcanzable(id: number, usuario: UsuarioAutenticado, accion: Accion): Promise<Equipo> {
    const equipo = await this.equipos.findOne({ where: { id } });
    if (!equipo || !puedeEnEdicion(usuario, Accion.ORGANIZACION_VER, equipo.fkWorkshop)) {
      throw new NotFoundException(`No existe el equipo ${id}`);
    }
    asegurarEnEquipo(usuario, accion, equipo, 'este equipo');
    return equipo;
  }

  /** La tarea, con el mismo criterio que su equipo. */
  private async tareaAlcanzable(id: number, usuario: UsuarioAutenticado, accion: Accion): Promise<Tarea> {
    const tarea = await this.tareas.findOne({ where: { id }, relations: { equipo: true } });
    if (!tarea || !puedeEnEdicion(usuario, Accion.ORGANIZACION_VER, tarea.equipo.fkWorkshop)) {
      throw new NotFoundException(`No existe la tarea ${id}`);
    }
    asegurarEnEquipo(usuario, accion, tarea.equipo, 'las tareas de este equipo');
    return tarea;
  }

  /** El hito, si quien pregunta lo gestiona en su edición; si no, no existe (404). */
  private async hitoAlcanzable(id: number, usuario: UsuarioAutenticado): Promise<Hito> {
    const hito = await this.hitos.findOne({ where: { id } });
    if (!hito || !puedeEnEdicion(usuario, Accion.ORGANIZACION_HITOS, hito.fkWorkshop)) {
      throw new NotFoundException(`No existe el hito ${id}`);
    }
    return hito;
  }

  /** Una tarea solo apunta a un hito de la edición de su equipo. */
  private async asegurarHitoDe(fkHito: number, fkWorkshop: number): Promise<void> {
    const hito = await this.hitos.findOne({ select: { id: true, fkWorkshop: true }, where: { id: fkHito } });
    if (!hito || hito.fkWorkshop !== fkWorkshop) {
      throw new BadRequestException('Ese hito no es de la organización de esta edición');
    }
  }

  /** 409 si otro equipo de la edición ya se llama así, sin distinguir mayúsculas. */
  private asegurarNombreLibre(existentes: Pick<Equipo, 'nombre'>[], nombre: string): void {
    const clave = claveDeNombre(nombre);
    if (existentes.some((equipo) => claveDeNombre(equipo.nombre) === clave)) {
      throw new ConflictException(`Ya hay un equipo llamado «${nombre}» en esta edición`);
    }
  }
}
