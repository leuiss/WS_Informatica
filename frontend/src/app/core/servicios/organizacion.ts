import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  Colaborador, Equipo, EstadoTarea, Hito, IntegranteEquipo, MINIMOS_EQUIPO, MINIMOS_HITO, MINIMOS_TAREA,
  TableroOrganizacion, Tarea, esPlazoValido,
} from '../modelos';
import { Autenticacion } from './autenticacion';
import { AvisoAntesDeGuardar, Borrador, camposDeLista, contarDiferencias } from './borrador';
import { API, Sobre, borrar, mensajeDeError, pedir } from './api';

/** Lo que se sabe de cada edición cuya organización se cargó. */
export interface EdicionOrganizacion {
  id: number;
  titulo: string;
  fecha: string;
  /** Si llegó la lista de colaboradores de la edición: solo a quien los asigna. */
  conColaboradores: boolean;
}

interface Estado {
  equipos: Equipo[];
  tareas: Tarea[];
  colaboradores: Colaborador[];
  hitos: Hito[];
}

const vacio = (): Estado => ({ equipos: [], tareas: [], colaboradores: [], hitos: [] });

/** Lo que se edita en línea, con el modo edición, y viaja con «Guardar cambios». */
const EDITABLES_EQUIPO = ['nombre', 'descripcion'] as const;
const EDITABLES_TAREA = ['titulo', 'descripcion', 'plazo', 'fkHito'] as const;
const EDITABLES_HITO = ['titulo', 'descripcion', 'fecha'] as const;

/**
 * Retrato para el borrador: solo lo que define cada cosa. El estado y el
 * responsable de una tarea no entran: se guardan al momento, en las dos copias.
 */
function retrato(estado: Estado): Record<string, string> {
  return {
    ...camposDeLista('organizacion-equipos', estado.equipos.map(({ id, nombre, descripcion }) => ({
      id, nombre, descripcion: descripcion ?? '',
    }))),
    ...camposDeLista('organizacion-tareas', estado.tareas.map(({ id, titulo, descripcion, plazo, fkEquipo, fkHito }) => ({
      id, titulo, descripcion: descripcion ?? '', plazo, fkEquipo, fkHito,
    }))),
    ...camposDeLista('organizacion-colaboradores', estado.colaboradores.map(({ id, fkEquipo }) => ({ id, fkEquipo }))),
    ...camposDeLista('organizacion-hitos', estado.hitos.map(({ id, titulo, descripcion, fecha }) => ({
      id, titulo, descripcion: descripcion ?? '', fecha,
    }))),
  };
}

/** Lo de una edición: sus equipos, sus tareas, sus colaboradores y sus hitos. */
function soloDe(estado: Estado, workshopId: number): Estado {
  const equipos = estado.equipos.filter((equipo) => equipo.fkWorkshop === workshopId);
  const ids = new Set(equipos.map((equipo) => equipo.id));
  return {
    equipos,
    tareas: estado.tareas.filter((tarea) => ids.has(tarea.fkEquipo)),
    colaboradores: estado.colaboradores.filter((colaborador) => colaborador.fkWorkshop === workshopId),
    hitos: estado.hitos.filter((hito) => hito.fkWorkshop === workshopId),
  };
}

function diferencias(antes: object, ahora: object, campos: readonly string[]): Record<string, unknown> {
  const a = antes as Record<string, unknown>;
  const b = ahora as Record<string, unknown>;
  return Object.fromEntries(
    campos.filter((campo) => JSON.stringify(a[campo] ?? null) !== JSON.stringify(b[campo] ?? null))
      .map((campo) => [campo, b[campo] ?? null]),
  );
}

/** Una tarea tal como la devuelve la API, sin lo que la pantalla no usa. */
function tareaDe(api: Tarea): Tarea {
  const { id, titulo, descripcion, estado, plazo, fkResponsable, fechaCompletada, fkEquipo, fkHito } = api;
  return { id, titulo, descripcion, estado, plazo, fkResponsable, fechaCompletada, fkEquipo, fkHito };
}

/** Un hito tal como lo devuelve la API, con su edición. */
function hitoDe(api: Hito): Hito {
  const { id, titulo, descripcion, fecha, fkWorkshop } = api;
  return { id, titulo, descripcion, fecha, fkWorkshop };
}

/** Lo nuevo va después de lo guardado, en el orden en que se agregó (sus ids temporales bajan). */
function porId(a: { id: number }, b: { id: number }): number {
  if ((a.id < 0) !== (b.id < 0)) return a.id < 0 ? 1 : -1;
  return Math.abs(a.id) - Math.abs(b.id);
}

/**
 * La organización previa de las ediciones, contra la API.
 *
 * Como en el resto del modo edición, guarda dos copias: lo confirmado por el
 * servidor y lo que hay en pantalla. Lo que definen los organizadores —los
 * equipos, quién está en cada uno y las tareas con su plazo— espera a
 * «Guardar cambios». Avanzar una tarea (su estado y su responsable), en
 * cambio, va a la API en el momento, como en la sala en vivo: es lo que hace
 * cada colaborador mientras trabaja, y no tiene modo edición.
 */
@Injectable({ providedIn: 'root' })
export class Organizacion {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(Autenticacion);
  private readonly borrador = inject(Borrador);

  private readonly servidor = signal<Estado>(vacio());
  private readonly local = signal<Estado>(vacio());
  private readonly _ediciones = signal<Readonly<Record<number, EdicionOrganizacion>>>({});

  /** Una sola petición por edición a la vez, aunque la pidan dos pantallas. */
  private readonly pedidos = new Map<number, Promise<void>>();

  /** Ids negativos para lo creado en pantalla y aún no guardado. */
  private siguienteTemporal = -1;

  /** Solo el número: renovar la sesión trae otra vez el perfil, y eso no debe borrar lo pendiente. */
  private readonly usuarioId = computed(() => this.auth.usuario()?.id ?? null);

  constructor() {
    this.borrador.registrar({
      base: () => retrato(this.base()),
      actual: () => retrato(this.local()),
      persistir: () => this.persistir(),
      descartar: () => this.local.set(structuredClone(this.servidor())),
      porCompletar: () => this.porCompletar(),
      antesDeGuardar: () => this.avisoDeBorrado(),
    });

    // Otra persona, otros permisos: lo que se veía de la organización ya no vale.
    effect(() => {
      this.usuarioId();
      untracked(() => this.olvidarTodo());
    });

    // La misma persona en otro equipo, otra edición u otro rol (lo trae
    // `Autenticacion.actualizarPerfil`): lo que llegó de cada tablero ya no
    // dice lo que puede ver, y se vuelve a pedir.
    effect(() => {
      const alcance = [this.usuarioId(), this.auth.rol(), this.auth.edicionVinculada(), this.auth.equipoPropio()];
      untracked(() => this.alCambiarAlcance(alcance.join('|')));
    });
  }

  private alcanceVisto: string | null = null;

  /** Los tableros ya cargados, otra vez, salvo los que tienen cambios sin guardar. */
  private alCambiarAlcance(alcance: string): void {
    const antes = this.alcanceVisto;
    this.alcanceVisto = alcance;
    // La primera vez, o con otra persona (eso ya lo borró todo), no hay nada que renovar.
    if (antes === null || antes === alcance || antes.split('|')[0] !== alcance.split('|')[0]) return;
    for (const id of Object.keys(this._ediciones()).map(Number)) {
      // Sin acceso ya a esa edición responde 404: lo dice su página al volver a entrar.
      void this.cargar(id).catch(() => undefined);
    }
  }

  // ─── Lectura ──────────────────────────────────────────────────────────

  edicion(workshopId: number): EdicionOrganizacion | undefined {
    return this._ediciones()[workshopId];
  }

  equiposDe(workshopId: number): Equipo[] {
    return this.local().equipos.filter((equipo) => equipo.fkWorkshop === workshopId).sort(porId);
  }

  equipo(id: number): Equipo | undefined {
    return this.local().equipos.find((equipo) => equipo.id === id);
  }

  /** Del plazo más cercano al más lejano; las que aún no tienen plazo, al final. */
  tareasDe(equipoId: number): Tarea[] {
    return this.local().tareas
      .filter((tarea) => tarea.fkEquipo === equipoId)
      .sort((a, b) => (a.plazo || '9999').localeCompare(b.plazo || '9999') || porId(a, b));
  }

  /** Las de todos los equipos de la edición: el progreso global. */
  tareasDeEdicion(workshopId: number): Tarea[] {
    return soloDe(this.local(), workshopId).tareas;
  }

  /** Los hitos de la edición, del más cercano al más lejano; los que aún no tienen fecha, al final. */
  hitosDe(workshopId: number): Hito[] {
    return this.local().hitos
      .filter((hito) => hito.fkWorkshop === workshopId)
      .sort((a, b) => (a.fecha || '9999').localeCompare(b.fecha || '9999') || porId(a, b));
  }

  /** Los colaboradores de la edición, para asignarlos: solo llegan a quien puede. */
  colaboradoresDe(workshopId: number): Colaborador[] {
    return this.local().colaboradores
      .filter((colaborador) => colaborador.fkWorkshop === workshopId)
      .sort((a, b) => a.nombreApellido.localeCompare(b.nombreApellido, 'es'));
  }

  /**
   * Quiénes forman el equipo según lo guardado: los que pueden ser
   * responsables de sus tareas. `undefined` si quien mira no puede verlos.
   */
  integrantesDe(equipo: Equipo): IntegranteEquipo[] | undefined {
    if (this._ediciones()[equipo.fkWorkshop]?.conColaboradores) {
      return this.servidor().colaboradores
        .filter((colaborador) => colaborador.fkEquipo === equipo.id)
        .map(({ id, nombreApellido, estado }) => ({ id, nombreApellido, estado }));
    }
    return equipo.integrantes;
  }

  /**
   * Cuántos forman el equipo, como quedará al guardar: con los colaboradores
   * de la edición a la vista se cuentan los de pantalla; si no, los de la API.
   */
  miembrosDe(equipo: Equipo): number {
    if (this._ediciones()[equipo.fkWorkshop]?.conColaboradores) {
      return this.local().colaboradores.filter((colaborador) => colaborador.fkEquipo === equipo.id).length;
    }
    return equipo.miembros;
  }

  // ─── Carga ────────────────────────────────────────────────────────────

  /**
   * El tablero de una edición, cada vez que se entra: así se ve lo que
   * avanzaron los demás. Con cambios sin guardar en ella se queda con lo que
   * hay, para no llevárselos por delante.
   */
  cargar(workshopId: number): Promise<void> {
    const enCurso = this.pedidos.get(workshopId);
    if (enCurso) return enCurso;
    if (this._ediciones()[workshopId] && this.hayPendientesEn(workshopId)) return Promise.resolve();

    const pedido = this.traer(workshopId).finally(() => this.pedidos.delete(workshopId));
    this.pedidos.set(workshopId, pedido);
    return pedido;
  }

  private async traer(workshopId: number): Promise<void> {
    const tablero = await pedir(
      this.http.get<Sobre<TableroOrganizacion>>(`${API}/organizacion/ediciones/${workshopId}`),
    );
    const equipos: Equipo[] = tablero.equipos.map(({ tareas: _tareas, ...equipo }) => ({ ...equipo, fkWorkshop: workshopId }));
    const tareas: Tarea[] = tablero.equipos.flatMap((equipo) =>
      equipo.tareas.map((tarea) => ({ ...tarea, fkEquipo: equipo.id })));
    const colaboradores: Colaborador[] = (tablero.colaboradores ?? []).map((colaborador) => ({
      ...colaborador, fkWorkshop: workshopId,
    }));
    const hitos: Hito[] = tablero.hitos.map((hito) => ({ ...hito, fkWorkshop: workshopId }));

    const reemplazar = (estado: Estado): Estado => {
      const anteriores = new Set(
        estado.equipos.filter((equipo) => equipo.fkWorkshop === workshopId).map((equipo) => equipo.id),
      );
      return {
        equipos: [...estado.equipos.filter((equipo) => equipo.fkWorkshop !== workshopId), ...equipos],
        tareas: [...estado.tareas.filter((tarea) => !anteriores.has(tarea.fkEquipo)), ...tareas],
        colaboradores: [
          ...estado.colaboradores.filter((colaborador) => colaborador.fkWorkshop !== workshopId), ...colaboradores,
        ],
        hitos: [...estado.hitos.filter((hito) => hito.fkWorkshop !== workshopId), ...hitos],
      };
    };
    this.servidor.update(reemplazar);
    this.local.update(reemplazar);
    this._ediciones.update((ediciones) => ({
      ...ediciones,
      [workshopId]: { ...tablero.edicion, conColaboradores: !!tablero.colaboradores },
    }));
  }

  // ─── Lo que definen los organizadores (modo edición) ──────────────────

  /** El equipo nace vacío, con su marcador a la vista, y no se guarda hasta tener nombre. */
  agregarEquipo(workshopId: number): Equipo {
    const nuevo: Equipo = {
      id: this.siguienteTemporal--, fkWorkshop: workshopId, nombre: '', descripcion: null, miembros: 0, integrantes: [],
    };
    this.cambiar((estado) => ({ ...estado, equipos: [...estado.equipos, nuevo] }));
    return nuevo;
  }

  actualizarEquipo(id: number, cambios: Partial<Pick<Equipo, 'nombre' | 'descripcion'>>): void {
    this.cambiar((estado) => ({
      ...estado,
      equipos: estado.equipos.map((equipo) => (equipo.id === id ? { ...equipo, ...cambios } : equipo)),
    }));
  }

  /** Como en la base de datos: sus tareas se van con él y sus colaboradores quedan sin equipo. */
  quitarEquipo(id: number): void {
    this.cambiar((estado) => ({
      ...estado,
      equipos: estado.equipos.filter((equipo) => equipo.id !== id),
      tareas: estado.tareas.filter((tarea) => tarea.fkEquipo !== id),
      colaboradores: estado.colaboradores.map((colaborador) =>
        colaborador.fkEquipo === id ? { ...colaborador, fkEquipo: null } : colaborador),
    }));
  }

  /** Pone al colaborador en un equipo, o lo deja sin equipo con `null`: uno solo a la vez. */
  asignar(colaboradorId: number, equipoId: number | null): void {
    this.cambiar((estado) => ({
      ...estado,
      colaboradores: estado.colaboradores.map((colaborador) =>
        colaborador.id === colaboradorId ? { ...colaborador, fkEquipo: equipoId } : colaborador),
    }));
  }

  /** La tarea nace sin título ni plazo, con sus marcadores: no se guarda hasta tenerlos. */
  agregarTarea(equipoId: number): Tarea {
    const nueva: Tarea = {
      id: this.siguienteTemporal--, fkEquipo: equipoId, titulo: '', descripcion: null, plazo: '', fkHito: null,
      estado: 'pendiente', fkResponsable: null, fechaCompletada: null,
    };
    this.cambiar((estado) => ({ ...estado, tareas: [...estado.tareas, nueva] }));
    return nueva;
  }

  /** El hito nace sin título ni fecha, con sus marcadores: no se guarda hasta tenerlos. */
  agregarHito(workshopId: number): Hito {
    const nuevo: Hito = { id: this.siguienteTemporal--, fkWorkshop: workshopId, titulo: '', descripcion: null, fecha: '' };
    this.cambiar((estado) => ({ ...estado, hitos: [...estado.hitos, nuevo] }));
    return nuevo;
  }

  actualizarHito(id: number, cambios: Partial<Pick<Hito, 'titulo' | 'descripcion' | 'fecha'>>): void {
    this.cambiar((estado) => ({
      ...estado,
      hitos: estado.hitos.map((hito) => (hito.id === id ? { ...hito, ...cambios } : hito)),
    }));
  }

  /** Como en la base de datos: sus tareas siguen, pero dejan de apuntar a él. */
  quitarHito(id: number): void {
    this.cambiar((estado) => ({
      ...estado,
      hitos: estado.hitos.filter((hito) => hito.id !== id),
      tareas: estado.tareas.map((tarea) => (tarea.fkHito === id ? { ...tarea, fkHito: null } : tarea)),
    }));
  }

  /**
   * Copia en esta edición, vacía, los equipos, las tareas y los hitos de otra:
   * va a la API en el momento, como crear una edición, y trae de nuevo el tablero.
   */
  async copiar(workshopId: number, desde: number): Promise<{ equipos: number; tareas: number; hitos: number }> {
    const copiado = await pedir(this.http.post<Sobre<{ equipos: number; tareas: number; hitos: number }>>(
      `${API}/organizacion/ediciones/${workshopId}/copia`, { desde },
    ));
    await this.traer(workshopId);
    return copiado;
  }

  actualizarTarea(id: number, cambios: Partial<Pick<Tarea, 'titulo' | 'descripcion' | 'plazo' | 'fkHito'>>): void {
    this.cambiar((estado) => ({
      ...estado,
      tareas: estado.tareas.map((tarea) => (tarea.id === id ? { ...tarea, ...cambios } : tarea)),
    }));
  }

  quitarTarea(id: number): void {
    this.cambiar((estado) => ({ ...estado, tareas: estado.tareas.filter((tarea) => tarea.id !== id) }));
  }

  // ─── Lo que hacen los colaboradores (al momento) ──────────────────────

  /**
   * Cambia el estado o el responsable de una tarea ya guardada. Va a la API en
   * el momento y entra en las dos copias: no es un cambio pendiente, y lo que
   * se estuviera editando de esa tarea sigue en pantalla.
   */
  async avanzar(tarea: Tarea, cambios: { estado?: EstadoTarea; fkResponsable?: number | null }): Promise<void> {
    const guardada = await pedir(
      this.http.patch<Sobre<Tarea>>(`${API}/organizacion/tareas/${tarea.id}/avance`, cambios),
    );
    const fijar = (estado: Estado): Estado => ({
      ...estado,
      tareas: estado.tareas.map((t) => (t.id === tarea.id
        ? { ...t, estado: guardada.estado, fkResponsable: guardada.fkResponsable, fechaCompletada: guardada.fechaCompletada }
        : t)),
    });
    this.servidor.update(fijar);
    this.local.update(fijar);
  }

  // ─── Guardado centralizado ────────────────────────────────────────────

  /**
   * Lo confirmado, sin lo que cae con un equipo o un hito quitados en
   * pantalla: quitar uno cuenta como un solo cambio, no como uno más por cada
   * tarea suya o que apuntaba a él.
   */
  private base(): Estado {
    const servidor = this.servidor();
    const local = this.local();
    const equiposQuedan = new Set(local.equipos.map((equipo) => equipo.id));
    const hitosQuedan = new Set(local.hitos.map((hito) => hito.id));
    const sinEquipo = new Set(servidor.equipos.filter((e) => !equiposQuedan.has(e.id)).map((e) => e.id));
    const sinHito = new Set(servidor.hitos.filter((h) => !hitosQuedan.has(h.id)).map((h) => h.id));
    if (!sinEquipo.size && !sinHito.size) return servidor;
    return {
      equipos: servidor.equipos,
      hitos: servidor.hitos,
      tareas: servidor.tareas
        .filter((tarea) => !sinEquipo.has(tarea.fkEquipo))
        .map((tarea) => (tarea.fkHito !== null && sinHito.has(tarea.fkHito) ? { ...tarea, fkHito: null } : tarea)),
      colaboradores: servidor.colaboradores.map((colaborador) =>
        colaborador.fkEquipo !== null && sinEquipo.has(colaborador.fkEquipo) ? { ...colaborador, fkEquipo: null } : colaborador),
    };
  }

  private hayPendientesEn(workshopId: number): boolean {
    return contarDiferencias(retrato(soloDe(this.servidor(), workshopId)), retrato(soloDe(this.local(), workshopId))) > 0;
  }

  /** Nombres y títulos vacíos y plazos que no son un día, entre lo nuevo y lo cambiado: la API los rechazaría. */
  private readonly porCompletar = computed(() => {
    const servidor = this.servidor();
    let faltan = 0;
    for (const equipo of this.local().equipos) {
      const antes = servidor.equipos.find((e) => e.id === equipo.id);
      if ((!antes || antes.nombre !== equipo.nombre) && equipo.nombre.trim().length < MINIMOS_EQUIPO.nombre) faltan++;
    }
    for (const tarea of this.local().tareas) {
      const antes = servidor.tareas.find((t) => t.id === tarea.id);
      if ((!antes || antes.titulo !== tarea.titulo) && tarea.titulo.trim().length < MINIMOS_TAREA.titulo) faltan++;
      if ((!antes || antes.plazo !== tarea.plazo) && !esPlazoValido(tarea.plazo)) faltan++;
    }
    for (const hito of this.local().hitos) {
      const antes = servidor.hitos.find((h) => h.id === hito.id);
      if ((!antes || antes.titulo !== hito.titulo) && hito.titulo.trim().length < MINIMOS_HITO.titulo) faltan++;
      if ((!antes || antes.fecha !== hito.fecha) && !esPlazoValido(hito.fecha)) faltan++;
    }
    return faltan;
  });

  /** Borrar un equipo no se deshace: se confirma antes de guardar. */
  private avisoDeBorrado(): AvisoAntesDeGuardar | null {
    const quedan = new Set(this.local().equipos.map((equipo) => equipo.id));
    const nombres = this.servidor().equipos.filter((equipo) => !quedan.has(equipo.id)).map((equipo) => equipo.nombre);
    if (!nombres.length) return null;
    return {
      titulo: nombres.length === 1 ? `¿Borrar el equipo «${nombres[0]}»?` : `¿Borrar ${nombres.length} equipos?`,
      mensaje: 'Se borrarán también sus tareas, y sus colaboradores quedarán sin equipo. No se puede deshacer.',
      elementos: nombres.length > 1 ? nombres : undefined,
      confirmar: 'Borrar',
    };
  }

  /**
   * Bajas, altas y cambios, en este orden: primero los equipos quitados (sus
   * tareas caen con ellos), luego las tareas quitadas, los hitos (quitados,
   * nuevos y cambiados), los equipos nuevos —para
   * que sus tareas y sus colaboradores tengan adónde ir—, los cambios de los
   * equipos, quién está en cada uno y, al final, las tareas. Lo confirmado se
   * actualiza con cada respuesta: si algo falla a mitad, lo ya enviado no se
   * repite al reintentar.
   */
  private async persistir(): Promise<void> {
    const tocadas = new Set<number>();

    for (const equipo of this.servidor().equipos.filter((s) => !this.local().equipos.some((l) => l.id === s.id))) {
      await this.enviarBorrado(this.http.delete(`${API}/organizacion/equipos/${equipo.id}`), `el borrado del equipo «${equipo.nombre}»`);
      tocadas.add(equipo.fkWorkshop);
      this.servidor.update((estado) => ({
        ...estado,
        equipos: estado.equipos.filter((e) => e.id !== equipo.id),
        tareas: estado.tareas.filter((t) => t.fkEquipo !== equipo.id),
        colaboradores: estado.colaboradores.map((c) => (c.fkEquipo === equipo.id ? { ...c, fkEquipo: null } : c)),
      }));
    }

    for (const tarea of this.servidor().tareas.filter((s) => !this.local().tareas.some((l) => l.id === s.id))) {
      await this.enviarBorrado(this.http.delete(`${API}/organizacion/tareas/${tarea.id}`), `el borrado de la tarea «${tarea.titulo}»`);
      this.servidor.update((estado) => ({ ...estado, tareas: estado.tareas.filter((t) => t.id !== tarea.id) }));
    }

    // Los hitos, antes que las tareas: las nuevas pueden apuntar a uno recién creado.
    for (const hito of this.servidor().hitos.filter((s) => !this.local().hitos.some((l) => l.id === s.id))) {
      await this.enviarBorrado(this.http.delete(`${API}/organizacion/hitos/${hito.id}`), `el borrado del hito «${hito.titulo}»`);
      this.servidor.update((estado) => ({
        ...estado,
        hitos: estado.hitos.filter((h) => h.id !== hito.id),
        tareas: estado.tareas.map((t) => (t.fkHito === hito.id ? { ...t, fkHito: null } : t)),
      }));
    }

    for (const hito of this.local().hitos.filter((l) => l.id < 0)) {
      const creado = hitoDe(await this.enviar(
        this.http.post<Sobre<Hito>>(`${API}/organizacion/hitos`, {
          fkWorkshop: hito.fkWorkshop, titulo: hito.titulo, descripcion: hito.descripcion, fecha: hito.fecha,
        }),
        `el hito «${hito.titulo}»`,
      ));
      this.local.update((estado) => ({
        ...estado,
        hitos: estado.hitos.map((h) => (h.id === hito.id ? creado : h)),
        tareas: estado.tareas.map((t) => (t.fkHito === hito.id ? { ...t, fkHito: creado.id } : t)),
      }));
      this.servidor.update((estado) => ({ ...estado, hitos: [...estado.hitos, creado] }));
    }

    for (const hito of this.local().hitos) {
      const antes = this.servidor().hitos.find((s) => s.id === hito.id);
      if (!antes) continue;
      const cambios = diferencias(antes, hito, EDITABLES_HITO);
      if (!Object.keys(cambios).length) continue;
      const guardado = hitoDe(await this.enviar(
        this.http.patch<Sobre<Hito>>(`${API}/organizacion/hitos/${hito.id}`, cambios),
        `el hito «${hito.titulo}»`,
      ));
      const fijar = (estado: Estado): Estado => ({
        ...estado,
        hitos: estado.hitos.map((h) => (h.id === hito.id ? guardado : h)),
      });
      this.servidor.update(fijar);
      this.local.update(fijar);
    }

    for (const equipo of this.local().equipos.filter((l) => l.id < 0)) {
      const creado = await this.enviar(
        this.http.post<Sobre<Equipo>>(`${API}/organizacion/equipos`, {
          fkWorkshop: equipo.fkWorkshop, nombre: equipo.nombre, descripcion: equipo.descripcion,
        }),
        `el equipo «${equipo.nombre}»`,
      );
      tocadas.add(equipo.fkWorkshop);
      const real: Equipo = {
        id: creado.id, fkWorkshop: equipo.fkWorkshop, nombre: creado.nombre, descripcion: creado.descripcion,
        miembros: 0, integrantes: [],
      };
      // El id temporal se cambia por el real: si luego falla otra cosa, el
      // reintento lo verá ya creado y no lo duplicará.
      this.local.update((estado) => ({
        ...estado,
        equipos: estado.equipos.map((e) => (e.id === equipo.id ? real : e)),
        tareas: estado.tareas.map((t) => (t.fkEquipo === equipo.id ? { ...t, fkEquipo: real.id } : t)),
        colaboradores: estado.colaboradores.map((c) => (c.fkEquipo === equipo.id ? { ...c, fkEquipo: real.id } : c)),
      }));
      this.servidor.update((estado) => ({ ...estado, equipos: [...estado.equipos, real] }));
    }

    for (const equipo of this.local().equipos) {
      const antes = this.servidor().equipos.find((s) => s.id === equipo.id);
      if (!antes) continue;
      const cambios = diferencias(antes, equipo, EDITABLES_EQUIPO);
      if (!Object.keys(cambios).length) continue;
      const guardado = await this.enviar(
        this.http.patch<Sobre<Equipo>>(`${API}/organizacion/equipos/${equipo.id}`, cambios),
        `el equipo «${equipo.nombre}»`,
      );
      const fijar = (estado: Estado): Estado => ({
        ...estado,
        equipos: estado.equipos.map((e) => (e.id === equipo.id
          ? { ...e, nombre: guardado.nombre, descripcion: guardado.descripcion }
          : e)),
      });
      this.servidor.update(fijar);
      this.local.update(fijar);
    }

    for (const colaborador of this.local().colaboradores) {
      const antes = this.servidor().colaboradores.find((s) => s.id === colaborador.id);
      if (!antes || antes.fkEquipo === colaborador.fkEquipo) continue;
      await this.enviar(
        this.http.patch<Sobre<unknown>>(`${API}/organizacion/colaboradores/${colaborador.id}`, { fkEquipo: colaborador.fkEquipo }),
        `el equipo de ${colaborador.nombreApellido}`,
      );
      tocadas.add(colaborador.fkWorkshop);
      this.servidor.update((estado) => ({
        ...estado,
        colaboradores: estado.colaboradores.map((c) => (c.id === colaborador.id ? { ...c, fkEquipo: colaborador.fkEquipo } : c)),
      }));
    }

    for (const tarea of this.local().tareas.filter((l) => l.id < 0)) {
      const creada = tareaDe(await this.enviar(
        this.http.post<Sobre<Tarea>>(`${API}/organizacion/tareas`, {
          fkEquipo: tarea.fkEquipo, titulo: tarea.titulo, descripcion: tarea.descripcion, plazo: tarea.plazo,
          fkHito: tarea.fkHito,
        }),
        `la tarea «${tarea.titulo}»`,
      ));
      this.local.update((estado) => ({ ...estado, tareas: estado.tareas.map((t) => (t.id === tarea.id ? creada : t)) }));
      this.servidor.update((estado) => ({ ...estado, tareas: [...estado.tareas, creada] }));
    }

    for (const tarea of this.local().tareas) {
      const antes = this.servidor().tareas.find((s) => s.id === tarea.id);
      if (!antes) continue;
      const cambios = diferencias(antes, tarea, EDITABLES_TAREA);
      if (!Object.keys(cambios).length) continue;
      const guardada = await this.enviar(
        this.http.patch<Sobre<Tarea>>(`${API}/organizacion/tareas/${tarea.id}`, cambios),
        `la tarea «${tarea.titulo}»`,
      );
      const fijar = (estado: Estado): Estado => ({
        ...estado,
        tareas: estado.tareas.map((t) => (t.id === tarea.id
          ? { ...t, titulo: guardada.titulo, descripcion: guardada.descripcion, plazo: guardada.plazo, fkHito: guardada.fkHito }
          : t)),
      });
      this.servidor.update(fijar);
      this.local.update(fijar);
    }

    // Lo que cambió quién forma cada equipo se vuelve a pedir: los integrantes
    // y sus cuentas los da el servidor.
    for (const workshopId of tocadas) await this.traer(workshopId).catch(() => undefined);
  }

  private async enviar<T>(peticion: Observable<Sobre<T>>, que: string): Promise<T> {
    try {
      return await pedir(peticion);
    } catch (error) {
      throw new Error(`No se pudo guardar ${que}: ${mensajeDeError(error, 'error desconocido')}`);
    }
  }

  private async enviarBorrado(peticion: Observable<unknown>, que: string): Promise<void> {
    try {
      await borrar(peticion);
    } catch (error) {
      throw new Error(`No se pudo guardar ${que}: ${mensajeDeError(error, 'error desconocido')}`);
    }
  }

  // ─── Internos ─────────────────────────────────────────────────────────

  /** Un cambio en pantalla: solo la copia local, a la espera de «Guardar cambios». */
  private cambiar(transformar: (estado: Estado) => Estado): void {
    this.local.update(transformar);
  }

  private olvidarTodo(): void {
    this.servidor.set(vacio());
    this.local.set(vacio());
    this._ediciones.set({});
    this.pedidos.clear();
  }
}
