import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  Archivo, EventoCronograma, Exposicion, ExposicionPropia, MINIMOS_EDICION, MINIMOS_EVENTO, MINIMOS_EXPOSICION,
  MINIMOS_TALLER, InscripcionDeTaller, NuevaInscripcionTaller, Rol, Taller, TallerPropio, Usuario, Workshop, errorCupo,
  porOrdenDescendente,
} from '../modelos';
import { Autenticacion } from './autenticacion';
import { AvisoAntesDeGuardar, Borrador, camposDeLista } from './borrador';
import { Usuarios } from './usuarios';
import { API, Sobre, borrar, esNoEncontrado, mensajeDeError, pedir } from './api';
import { errorEnlaceYoutube } from '../utilidades/youtube';
import { errorCorreo, errorFono } from '../utilidades/contacto';
import { CABECERA_CAPTCHA } from '../utilidades/captcha';

interface Estado {
  ediciones: Workshop[];
  exposiciones: Exposicion[];
  talleres: Taller[];
  cronograma: EventoCronograma[];
}

type Lista = 'exposiciones' | 'talleres' | 'cronograma';
type Entidad = { id: number };

const estadoVacio = (): Estado => ({ ediciones: [], exposiciones: [], talleres: [], cronograma: [] });

/**
 * Campos que se editan en línea y viajan en el guardado centralizado.
 *
 * El «ojo» de una edición (`estado`) también espera al guardado, pero viaja
 * por su propia ruta: ver `retrato` y `persistir`. Abrir o cerrar las
 * postulaciones o las inscripciones de una edición también espera, como el
 * ojo, pero viaja con los demás datos; y lo mismo el cupo de un taller y sus
 * inscripciones (su `estado`), que se cambian en su página.
 *
 * Todo campo que una pantalla deje editar en línea tiene que figurar aquí: el
 * que falte cambia en pantalla, pero ni suma al contador ni viaja al guardar.
 */
const EDITABLES_EDICION = [
  'titulo', 'fecha', 'lugar', 'descripcion', 'enlaceYtb', 'postulacionesAbiertas',
  'inscripcionesAbiertas', 'enVivo',
] as const;
const EDITABLES_EXPOSICION = [
  'nomExpositores', 'titulo', 'organizacion', 'descripcion', 'etiquetas', 'correo', 'fono',
  'fkExpositor',
] as const;
const EDITABLES_TALLER = [
  'nomTalleristas', 'titulo', 'descripcion', 'fecha', 'lugar', 'etiquetas',
  'correo', 'fono', 'requisitos', 'fkTallerista', 'estado', 'maxCupos',
] as const;
const EDITABLES_EVENTO = ['titulo', 'descripcion', 'hora', 'orden', 'color'] as const;

/** Lo que se envía al crear: lo editable más lo que fija la tarjeta al nacer. */
const ALTA: Record<Lista, readonly string[]> = {
  exposiciones: [...EDITABLES_EXPOSICION, 'fkWorkshop'],
  talleres: [...EDITABLES_TALLER, 'fkWorkshop'],
  cronograma: [...EDITABLES_EVENTO, 'fkWorkshop'],
};

/** Actividades con documentos e imágenes propias. */
export type TipoActividad = 'exposiciones' | 'talleres';

/** Ruta de la API que guarda las imágenes de cada lista. */
const RUTA_IMAGEN = {
  ediciones: 'workshops',
  exposiciones: 'exposiciones',
  talleres: 'talleres',
} as const;
export type ListaConImagen = keyof typeof RUTA_IMAGEN;
const EDITABLES: Record<Lista, readonly string[]> = {
  exposiciones: EDITABLES_EXPOSICION,
  talleres: EDITABLES_TALLER,
  cronograma: EDITABLES_EVENTO,
};

/**
 * Caracteres mínimos de cada campo obligatorio: los `MINIMOS_*` de los
 * modelos, que repiten los `@Length` de la API. Cada etiqueta, además, tiene
 * que llevar algo escrito: una vacía no dice nada.
 */
const MINIMOS: Record<Lista, Readonly<Record<string, number>>> = {
  exposiciones: MINIMOS_EXPOSICION,
  talleres: MINIMOS_TALLER,
  cronograma: MINIMOS_EVENTO,
};

/**
 * Cuántos de estos campos de la entidad no llegan a su mínimo o la API los
 * rechazaría: el correo y el teléfono de contacto son opcionales, pero si se
 * escriben tienen que servir.
 */
function incompletos(lista: Lista, entidad: object, campos: readonly string[]): number {
  const datos = entidad as Record<string, unknown>;
  let faltan = 0;
  for (const campo of campos) {
    if (campo === 'etiquetas') {
      faltan += ((datos[campo] as string[] | undefined) ?? []).filter((e) => !e.trim()).length;
    } else if (campo === 'correo') {
      if (errorCorreo(datos[campo] as string | null)) faltan++;
    } else if (campo === 'fono') {
      if (errorFono(datos[campo] as string | null)) faltan++;
    } else if (campo === 'maxCupos') {
      if (errorCupo(entidad as Taller)) faltan++;
    } else if (campo in MINIMOS[lista] && String(datos[campo] ?? '').trim().length < MINIMOS[lista][campo]) {
      faltan++;
    }
  }
  return faltan;
}

function elegir(entidad: object, campos: readonly string[]): Record<string, unknown> {
  const origen = entidad as Record<string, unknown>;
  return Object.fromEntries(campos.map((campo) => [campo, origen[campo]]));
}

function diferencias(antes: object, ahora: object, campos: readonly string[]): Record<string, unknown> {
  const a = antes as Record<string, unknown>;
  const b = ahora as Record<string, unknown>;
  return Object.fromEntries(
    campos
      .filter((campo) => JSON.stringify(a[campo]) !== JSON.stringify(b[campo]))
      .map((campo) => [campo, b[campo]]),
  );
}

/** Retrato para el borrador: los campos editables en línea, más el «ojo» y el orden de cada edición. */
function retrato(estado: Estado): Record<string, string> {
  const editables = <T extends Entidad>(lista: T[], campos: readonly string[]) =>
    lista.map((item) => ({ id: item.id, ...elegir(item, campos) }));

  return {
    ...camposDeLista('ediciones', editables(estado.ediciones, [...EDITABLES_EDICION, 'estado', 'ordenVisual'])),
    ...camposDeLista('exposiciones', editables(estado.exposiciones, EDITABLES_EXPOSICION)),
    ...camposDeLista('talleres', editables(estado.talleres, EDITABLES_TALLER)),
    ...camposDeLista('cronograma', editables(estado.cronograma, EDITABLES_EVENTO)),
  };
}

/**
 * El estado sin el contenido de las ediciones que se van a eliminar: se va con
 * ellas, así que ni cuenta como un cambio aparte ni impide guardar.
 */
function sinContenidoDe(estado: Estado, ids: ReadonlySet<number>): Estado {
  if (!ids.size) return estado;
  const conserva = (item: { fkWorkshop: number }) => !ids.has(item.fkWorkshop);
  return {
    ediciones: estado.ediciones,
    exposiciones: estado.exposiciones.filter(conserva),
    talleres: estado.talleres.filter(conserva),
    cronograma: estado.cronograma.filter(conserva),
  };
}

function descripcionDe(clave: Lista, item: object): string {
  const datos = item as Record<string, unknown>;
  if (clave === 'exposiciones') return `la exposición «${datos['titulo']}»`;
  if (clave === 'talleres') return `el taller «${datos['titulo']}»`;
  return `el evento «${datos['titulo']}» del cronograma`;
}

/**
 * Ediciones del Workshop y su contenido, contra la API.
 *
 * Guarda dos copias: lo confirmado por el servidor y lo que hay en pantalla.
 * Las ediciones en línea tocan solo la de pantalla; «Guardar cambios» envía la
 * diferencia —altas, bajas y campos cambiados— y actualiza lo confirmado a
 * medida que el servidor responde. Si algo falla a mitad, lo ya enviado queda
 * confirmado y el resto sigue pendiente, sin riesgo de duplicarlo al reintentar.
 *
 * Las acciones puntuales (crear una edición, inscribirse) no esperan al
 * guardado: van a la API en el momento y actualizan las dos
 * copias. Publicar u ocultar una edición y eliminarla, en cambio, sí esperan:
 * son el ojo y la papelera de «Todas las ediciones».
 */
@Injectable({ providedIn: 'root' })
export class Workshops {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(Autenticacion);
  private readonly borrador = inject(Borrador);
  private readonly usuarios = inject(Usuarios);

  private readonly servidor = signal<Estado>(estadoVacio());
  private readonly local = signal<Estado>(estadoVacio());

  private readonly _edicionesListas = signal(false);
  /** Si ya llegó la lista de ediciones: distingue «cargando» de «no hay». */
  readonly edicionesListas = this._edicionesListas.asReadonly();

  private avisarPrimeraLista!: () => void;
  /**
   * Se cumple cuando llega la primera lista de ediciones de la sesión (o falla
   * su carga). Lo espera quien necesita elegir una al entrar, como la
   * organización del administrador, que empieza por la última.
   */
  readonly primeraLista = new Promise<void>((resolver) => (this.avisarPrimeraLista = resolver));

  /** Una sola petición por edición, aunque varias pantallas la pidan a la vez. */
  private readonly contenidoPedido = new Map<number, Promise<void>>();
  private rutaEdiciones = '';

  /** Ids negativos para lo creado en pantalla y aún no guardado. */
  private siguienteTemporal = -1;

  /**
   * Id que recibió en el servidor cada tarjeta creada en pantalla, por
   * `<lista>:<id temporal>`. Lo consultan los medios: la foto de una tarjeta
   * nueva se elige antes de que la tarjeta exista, y al guardar hay que saber
   * en qué fila dejar su ruta.
   */
  private readonly _idsReales = signal<Record<string, number>>({});
  readonly idsReales = this._idsReales.asReadonly();

  /**
   * Ediciones que la papelera marcó para eliminar al guardar. Siguen en las dos
   * copias hasta entonces: así su tarjeta no desaparece y se puede desmarcar.
   */
  private readonly _porEliminar = signal<ReadonlySet<number>>(new Set());
  readonly porEliminar = this._porEliminar.asReadonly();

  constructor() {
    this.borrador.registrar({
      base: () => retrato(sinContenidoDe(this.servidor(), this._porEliminar())),
      // Una edición marcada falta en lo de pantalla: cuenta como un solo
      // cambio, aunque tuviera otros pendientes dentro.
      actual: () => {
        const ids = this._porEliminar();
        const local = sinContenidoDe(this.local(), ids);
        return retrato({ ...local, ediciones: local.ediciones.filter((w) => !ids.has(w.id)) });
      },
      persistir: () => this.persistir(),
      descartar: () => {
        this.local.set(structuredClone(this.servidor()));
        this._porEliminar.set(new Set());
      },
      porCompletar: () => this.porCompletar(),
      antesDeGuardar: () => this.avisoDeEliminacion(),
    });

    // Quién es decide qué ediciones ve: un organizador también las privadas.
    effect(() => {
      this.auth.rol();
      untracked(() => void this.cargarEdiciones());
    });
  }

  // ─── Lectura ──────────────────────────────────────────────────────────

  readonly ediciones = computed(() => this.local().ediciones);

  /**
   * Ediciones públicas según lo guardado, no según lo de pantalla: pulsar el
   * ojo en modo edición no cambia el menú ni «Ediciones pasadas» hasta
   * «Guardar cambios». Los demás datos de cada una (nombre…) sí salen de
   * pantalla, como en el resto de la plataforma.
   */
  private readonly publicasGuardadas = computed(
    () => new Set(this.servidor().ediciones.filter((w) => w.estado).map((w) => w.id)),
  );

  /** ¿Es pública según lo guardado? El ojo pulsado y sin guardar no cuenta. */
  esPublicaGuardada(id: number): boolean {
    return this.publicasGuardadas().has(id);
  }

  /**
   * ¿Recibe postulaciones según lo guardado? Lo usa el formulario: abrirlas en
   * modo edición sin guardar no lo abre, porque la API las seguiría rechazando.
   */
  postulacionesAbiertasGuardadas(id: number): boolean {
    return !!this.servidor().ediciones.find((w) => w.id === id)?.postulacionesAbiertas;
  }

  /**
   * Edición que enseña la barra de navegación: de entre las públicas, la
   * última según el orden guardado (`ordenVisual`), como el ojo: arrastrarla
   * en modo edición no cambia el menú hasta «Guardar cambios». `undefined` si
   * ninguna es pública.
   */
  readonly ultimaEdicionPublica = computed<Workshop | undefined>(() => {
    const [ultima] = this.servidor().ediciones.filter((w) => w.estado).sort(porOrdenDescendente);
    return ultima && this.ediciones().find((w) => w.id === ultima.id);
  });

  /** Ediciones públicas, sin la que ya enseña el menú por su cuenta. */
  readonly edicionesPasadasPublicas = computed(() => {
    const publicas = this.publicasGuardadas();
    const enElMenu = this.ultimaEdicionPublica()?.id;
    return this.ediciones()
      .filter((w) => publicas.has(w.id) && w.id !== enElMenu)
      .sort(porOrdenDescendente);
  });

  /** Todas las ediciones que puede ver quien mira, de la última a la primera. */
  readonly todasLasEdiciones = computed(() => [...this.ediciones()].sort(porOrdenDescendente));

  obtenerPorSlug(slug: string): Workshop | undefined {
    return this.ediciones().find((w) => w.slug === slug);
  }

  obtenerPorId(id: number): Workshop | undefined {
    return this.ediciones().find((w) => w.id === id);
  }

  exposicionesDe(workshopId: number): Exposicion[] {
    return this.local().exposiciones.filter((e) => e.fkWorkshop === workshopId);
  }

  exposicionPorId(id: number): Exposicion | undefined {
    return this.local().exposiciones.find((e) => e.id === id);
  }

  talleresDe(workshopId: number): Taller[] {
    return this.local().talleres.filter((t) => t.fkWorkshop === workshopId);
  }

  tallerPorId(id: number): Taller | undefined {
    return this.local().talleres.find((t) => t.id === id);
  }

  cronogramaDe(workshopId: number): EventoCronograma[] {
    return this.local()
      .cronograma.filter((c) => c.fkWorkshop === workshopId)
      .sort((a, b) => a.orden - b.orden);
  }

  /**
   * Cuentas a las que se puede asignar una actividad de esta edición: las de
   * ese rol vinculadas a ella, que es lo que exige la API. Incluye las
   * desactivadas: si una ya tiene asignación, el selector debe poder mostrarla.
   */
  personasConRol(rol: Rol, workshopId: number | null | undefined): Usuario[] {
    return this.usuarios.lista().filter((u) => u.rol === rol && u.fkWorkshop === workshopId);
  }

  /** Trae las cuentas para los selectores de asignación. */
  cargarPersonas(): void {
    if (!this.usuarios.lista().length && !this.usuarios.cargando()) this.usuarios.cargar();
  }

  // ─── Carga ────────────────────────────────────────────────────────────

  private async cargarEdiciones(): Promise<void> {
    // Hasta saber si hay sesión no se sabe qué lista corresponde.
    await this.auth.sesionResuelta;
    // Fila «Ver las ediciones privadas/ocultas» de la Tabla RBAC v13: quien la
    // tiene las ve todas, aunque después solo pueda modificar la suya.
    const ruta = this.auth.puede('instancia.ver-ocultas')
      ? `${API}/workshops/todas`
      : `${API}/workshops`;
    if (ruta === this.rutaEdiciones) return;
    this.rutaEdiciones = ruta;

    try {
      const ediciones = await pedir(this.http.get<Sobre<Workshop[]>>(ruta));
      this.incorporar((e) => ({ ...e, ediciones }));
    } catch (error) {
      this.rutaEdiciones = '';
      console.error('[Workshops] No se pudieron cargar las ediciones:', error);
    } finally {
      this._edicionesListas.set(true);
      this.avisarPrimeraLista();
    }
  }

  /** Exposiciones, talleres y cronograma de una edición, una sola vez. */
  asegurarContenido(workshopId: number): Promise<void> {
    if (workshopId <= 0) return Promise.resolve();
    let pedido = this.contenidoPedido.get(workshopId);
    if (!pedido) {
      pedido = this.cargarContenido(workshopId).catch((error) => {
        // Se olvida el intento fallido para que la próxima visita lo reintente.
        this.contenidoPedido.delete(workshopId);
        console.error(`[Workshops] No se pudo cargar la edición ${workshopId}:`, error);
      });
      this.contenidoPedido.set(workshopId, pedido);
    }
    return pedido;
  }

  private async cargarContenido(id: number): Promise<void> {
    const [exposiciones, talleres, cronograma] = await Promise.all([
      pedir(this.http.get<Sobre<Exposicion[]>>(`${API}/exposiciones`, { params: { workshopId: id } })),
      pedir(this.http.get<Sobre<Taller[]>>(`${API}/talleres`, { params: { workshopId: id } })),
      pedir(this.http.get<Sobre<EventoCronograma[]>>(`${API}/cronograma`, { params: { workshopId: id } })),
    ]);
    this.incorporar((e) => ({
      ...e,
      exposiciones: [...e.exposiciones.filter((x) => x.fkWorkshop !== id), ...exposiciones],
      talleres: [...e.talleres.filter((x) => x.fkWorkshop !== id), ...talleres],
      cronograma: [...e.cronograma.filter((x) => x.fkWorkshop !== id), ...cronograma],
    }));
  }

  /** Un taller suelto, para su página de detalle. `undefined` si no existe o no se puede ver. */
  async cargarTaller(id: number): Promise<Taller | undefined> {
    const ya = this.tallerPorId(id);
    if (ya) return ya;
    try {
      const taller = await pedir(this.http.get<Sobre<Taller>>(`${API}/talleres/${id}`));
      this.incorporar((e) => ({ ...e, talleres: [...e.talleres, taller] }));
      return taller;
    } catch (error) {
      if (esNoEncontrado(error)) return undefined;
      throw error;
    }
  }

  /** Una exposición suelta, para su página de detalle. */
  async cargarExposicion(id: number): Promise<Exposicion | undefined> {
    const ya = this.exposicionPorId(id);
    if (ya) return ya;
    try {
      const exposicion = await pedir(this.http.get<Sobre<Exposicion>>(`${API}/exposiciones/${id}`));
      this.incorporar((e) => ({ ...e, exposiciones: [...e.exposiciones, exposicion] }));
      return exposicion;
    } catch (error) {
      if (esNoEncontrado(error)) return undefined;
      throw error;
    }
  }

  // ─── Ediciones: acciones inmediatas ───────────────────────────────────

  /** El año no viaja: sale de la fecha del evento. */
  async crearInstancia(datos: {
    titulo: string;
    fecha: string;
  }): Promise<Workshop> {
    const nueva = await pedir(this.http.post<Sobre<Workshop>>(`${API}/workshops`, datos));
    this.incorporar((e) => ({ ...e, ediciones: [nueva, ...e.ediciones] }));
    return nueva;
  }

  /**
   * Guarda la ruta de una imagen en su columna. La llama `Medios` después de
   * subir el archivo; el servidor borra el que sustituye.
   */
  async fijarImagen(lista: ListaConImagen, id: number, campo: string, ruta: string | null): Promise<void> {
    await pedir(this.http.patch<Sobre<unknown>>(`${API}/${RUTA_IMAGEN[lista]}/${id}`, { [campo]: ruta }));
    this.fijarCampos(lista, id, { [campo]: ruta });
  }

  /** El id real de una tarjeta creada en pantalla, una vez guardada. */
  idReal(lista: ListaConImagen, idTemporal: number): number | undefined {
    return this._idsReales()[`${lista}:${idTemporal}`];
  }

  /** ¿Sigue en pantalla? Una tarjeta quitada antes de guardar ya no se espera. */
  existeEnPantalla(lista: ListaConImagen, id: number): boolean {
    return (this.local()[lista] as Entidad[]).some((x) => x.id === id);
  }

  /** La ruta guardada de una imagen, para enseñarla. */
  imagenDe(lista: ListaConImagen, id: number, campo: string): string | null {
    const entidad = (this.local()[lista] as Entidad[]).find((x) => x.id === id);
    return ((entidad as Record<string, unknown> | undefined)?.[campo] as string | null) ?? null;
  }

  // ─── Ediciones: cambios en línea ──────────────────────────────────────

  /** Edita los datos de cabecera de una edición (título, fecha, lugar…). */
  actualizarEdicion(id: number, cambios: Partial<Workshop>): void {
    this.cambiarEnPantalla((e) => ({
      ...e,
      ediciones: e.ediciones.map((w) => (w.id === id ? { ...w, ...cambios } : w)),
    }));
  }

  /*
   * El ojo y la papelera se excluyen: una edición se oculta (o se publica) o
   * se elimina, no las dos cosas. Manda el último que se pulsó, que deshace lo
   * que el otro tuviera pendiente; ninguno de los dos se bloquea.
   */

  /** El ojo: la edición pasa a pública u oculta al guardar, y deja de estar marcada para eliminar. */
  alternarVisibilidad(id: number): void {
    this.desmarcarEliminacion(id);
    this.cambiarEnPantalla((e) => ({
      ...e,
      ediciones: e.ediciones.map((w) => (w.id === id ? { ...w, estado: !w.estado } : w)),
    }));
  }

  /**
   * La papelera: marca la edición para eliminarla al guardar, o la desmarca.
   * Al marcarla, el ojo vuelve a lo guardado: no se va a ocultar algo que se elimina.
   */
  alternarEliminacion(id: number): void {
    if (this._porEliminar().has(id)) {
      this.desmarcarEliminacion(id);
      return;
    }
    const guardada = this.servidor().ediciones.find((w) => w.id === id);
    if (guardada) {
      this.cambiarEnPantalla((e) => ({
        ...e,
        ediciones: e.ediciones.map((w) => (w.id === id ? { ...w, estado: guardada.estado } : w)),
      }));
    }
    this._porEliminar.update((ids) => new Set(ids).add(id));
  }

  private desmarcarEliminacion(id: number): void {
    if (!this._porEliminar().has(id)) return;
    this._porEliminar.update((ids) => new Set([...ids].filter((x) => x !== id)));
  }

  /**
   * Cambia el orden de las ediciones: `ids` son todas, ya en el orden nuevo,
   * de la que se muestra primero (la última) a la que se muestra al final.
   *
   * Como en el cronograma, se reparten los mismos valores de `ordenVisual` que
   * ya tenían, de mayor a menor: así solo cambian —y solo cuentan como cambio
   * pendiente— las ediciones que de verdad se movieron.
   */
  reordenarEdiciones(ids: number[]): void {
    const valores = this.ediciones()
      .map((w) => w.ordenVisual)
      .sort((a, b) => b - a);
    if (valores.length !== ids.length) return;

    const ordenNuevo = new Map(ids.map((id, posicion) => [id, valores[posicion]]));
    this.cambiarEnPantalla((e) => ({
      ...e,
      ediciones: e.ediciones.map((w) => {
        const ordenVisual = ordenNuevo.get(w.id);
        return ordenVisual === undefined ? w : { ...w, ordenVisual };
      }),
    }));
  }

  // ─── Exposiciones (tarjetas de la sección «Expositores») ──────────────

  /**
   * Nace sin cuenta: la crean los organizadores, que la completan y, si
   * quieren, la asignan después a una cuenta de expositor.
   */
  agregarExposicion(workshopId: number): Exposicion {
    const ahora = new Date().toISOString();
    const nueva: Exposicion = {
      id: this.siguienteTemporal--,
      fkWorkshop: workshopId,
      fkExpositor: null,
      // Sin textos de relleno: la tarjeta nace vacía, con el marcador de cada
      // campo a la vista, y no se guarda hasta completarla.
      nomExpositores: '',
      titulo: '',
      organizacion: '',
      descripcion: '',
      etiquetas: [],
      correo: null,
      fono: null,
      imgExpositor1: null,
      imgExpositor2: null,
      documentos: [],
      // Como en la base de datos: nace con la sala en vivo cerrada.
      salaAbierta: false,
      fechaCreado: ahora,
      fechaModificado: ahora,
    };
    this.cambiarEnPantalla((e) => ({ ...e, exposiciones: [...e.exposiciones, nueva] }));
    return nueva;
  }

  /**
   * La sala en vivo de una exposición, abierta o cerrada según la API. No es
   * un cambio pendiente: la sala se abre y se cierra al momento (`Vivo`), y
   * esto solo lo refleja en las dos copias, para el distintivo «En vivo» de su
   * tarjeta.
   */
  reflejarSala(id: number, salaAbierta: boolean): void {
    if (this.exposicionPorId(id)?.salaAbierta === salaAbierta) return;
    this.fijarCampos('exposiciones', id, { salaAbierta });
  }

  actualizarExposicion(id: number, cambios: Partial<Exposicion>): void {
    this.cambiarEnPantalla((e) => ({
      ...e,
      exposiciones: e.exposiciones.map((x) => (x.id === id ? { ...x, ...cambios } : x)),
    }));
  }

  quitarExposicion(id: number): void {
    this.cambiarEnPantalla((e) => ({
      ...e,
      exposiciones: e.exposiciones.filter((x) => x.id !== id),
    }));
  }

  // ─── Exposiciones y talleres: comunes ─────────────────────────────────

  /** Asigna la actividad a una cuenta, o la deja sin asignar con `null`. */
  asignar(tipo: TipoActividad, id: number, usuarioId: number | null): void {
    const campo = tipo === 'exposiciones' ? 'fkExpositor' : 'fkTallerista';
    this.cambiarEnPantalla((e) => ({
      ...e,
      [tipo]: (e[tipo] as Entidad[]).map((x) => (x.id === id ? { ...x, [campo]: usuarioId } : x)),
    }));
  }

  agregarEtiqueta(tipo: TipoActividad, id: number): void {
    const etiquetas = this.etiquetasDe(tipo, id);
    // Vacía, con su marcador: hasta que se escriba algo no deja guardar.
    if (etiquetas) this.fijarEtiquetas(tipo, id, [...etiquetas, '']);
  }

  actualizarEtiqueta(tipo: TipoActividad, id: number, indice: number, texto: string): void {
    const etiquetas = this.etiquetasDe(tipo, id);
    if (etiquetas) this.fijarEtiquetas(tipo, id, etiquetas.map((e, i) => (i === indice ? texto : e)));
  }

  quitarEtiqueta(tipo: TipoActividad, id: number, indice: number): void {
    const etiquetas = this.etiquetasDe(tipo, id);
    if (etiquetas) this.fijarEtiquetas(tipo, id, etiquetas.filter((_, i) => i !== indice));
  }

  /**
   * Adjunta un documento a una exposición o un taller. Lo llama el guardado
   * de `Documentos`, que es quien acumula lo pendiente hasta «Guardar cambios».
   */
  async subirDocumento(tipo: TipoActividad, id: number, archivo: File): Promise<Archivo> {
    const formulario = new FormData();
    formulario.append('archivo', archivo);
    formulario.append(tipo === 'exposiciones' ? 'fkExposicion' : 'fkTaller', String(id));
    const documento = await pedir(this.http.post<Sobre<Archivo>>(`${API}/archivos`, formulario));
    this.fijarCampos(tipo, id, { documentos: [documento, ...this.documentosDe(tipo, id)] });
    return documento;
  }

  async eliminarDocumento(tipo: TipoActividad, id: number, documentoId: number): Promise<void> {
    await borrar(this.http.delete(`${API}/archivos/${documentoId}`));
    this.fijarCampos(tipo, id, {
      documentos: this.documentosDe(tipo, id).filter((d) => d.id !== documentoId),
    });
  }

  private documentosDe(tipo: TipoActividad, id: number): Archivo[] {
    const entidad = (this.servidor()[tipo] as (Exposicion | Taller)[]).find((x) => x.id === id);
    return entidad?.documentos ?? [];
  }

  private etiquetasDe(tipo: TipoActividad, id: number): string[] | undefined {
    return (this.local()[tipo] as (Exposicion | Taller)[]).find((x) => x.id === id)?.etiquetas;
  }

  private fijarEtiquetas(tipo: TipoActividad, id: number, etiquetas: string[]): void {
    this.cambiarEnPantalla((e) => ({
      ...e,
      [tipo]: (e[tipo] as Entidad[]).map((x) => (x.id === id ? { ...x, etiquetas } : x)),
    }));
  }

  // ─── Talleres ─────────────────────────────────────────────────────────

  /**
   * Nace sin cuenta: lo crean los organizadores, que lo completan y, si
   * quieren, lo asignan después a una cuenta de tallerista.
   */
  agregarTaller(workshopId: number): Taller {
    const ahora = new Date().toISOString();
    const nuevo: Taller = {
      id: this.siguienteTemporal--,
      fkWorkshop: workshopId,
      fkTallerista: null,
      // Sin textos de relleno: la tarjeta nace vacía, con el marcador de cada
      // campo a la vista, y no se guarda hasta completarla.
      nomTalleristas: '',
      titulo: '',
      descripcion: '',
      // Fecha y lugar «Por definir» hasta que se escriban.
      fecha: null,
      lugar: null,
      etiquetas: [],
      correo: null,
      fono: null,
      imgTallerista1: null,
      imgTallerista2: null,
      maxCupos: 10,
      inscritos: 0,
      requisitos: null,
      estado: true,
      documentos: [],
      fechaCreado: ahora,
      fechaModificado: ahora,
    };
    this.cambiarEnPantalla((e) => ({ ...e, talleres: [...e.talleres, nuevo] }));
    return nuevo;
  }

  actualizarTaller(id: number, cambios: Partial<Taller>): void {
    this.cambiarEnPantalla((e) => ({
      ...e,
      talleres: e.talleres.map((t) => (t.id === id ? { ...t, ...cambios } : t)),
    }));
  }

  quitarTaller(id: number): void {
    this.cambiarEnPantalla((e) => ({ ...e, talleres: e.talleres.filter((t) => t.id !== id) }));
  }

  /**
   * Inscribe a alguien con los datos del formulario. Los motivos de rechazo
   * (cerrado, sin cupos, correo repetido) los da la API.
   */
  async inscribirEnTaller(id: number, datos: NuevaInscripcionTaller, captcha: string): Promise<void> {
    await pedir(
      this.http.post<Sobre<unknown>>(`${API}/talleres/${id}/inscripcion`, datos, {
        headers: { [CABECERA_CAPTCHA]: captcha },
      }),
    );
    const taller = this.servidor().talleres.find((t) => t.id === id);
    if (taller) this.fijarCampos('talleres', id, { inscritos: taller.inscritos + 1 });
  }

  descontarInscrito(id: number): void {
    const taller = this.servidor().talleres.find((t) => t.id === id);
    if (taller) this.fijarCampos('talleres', id, { inscritos: Math.max(taller.inscritos - 1, 0) });
  }

  /**
   * Quién se inscribió en el taller, de la última inscripción a la primera.
   * No se guarda aquí: es de solo lectura y cada visita la pide de nuevo. La
   * API la da solo a quien tiene «Ver inscripciones al taller» sobre él.
   */
  inscripcionesDeTaller(id: number): Promise<InscripcionDeTaller[]> {
    return pedir(this.http.get<Sobre<InscripcionDeTaller[]>>(`${API}/talleres/${id}/inscripciones`));
  }

  talleresPropios(): Promise<TallerPropio[]> {
    return pedir(this.http.get<Sobre<TallerPropio[]>>(`${API}/talleres/mios`));
  }

  exposicionesPropias(): Promise<ExposicionPropia[]> {
    return pedir(this.http.get<Sobre<ExposicionPropia[]>>(`${API}/exposiciones/mias`));
  }

  /**
   * El taller tal como lo confirmó el servidor, sin lo pendiente. Lo usa el
   * editor del cupo para «Cancelar» y para saber si queda algo por guardar.
   */
  tallerConfirmado(id: number): Taller | undefined {
    return this.servidor().talleres.find((t) => t.id === id);
  }

  // ─── Cronograma ───────────────────────────────────────────────────────

  agregarEvento(workshopId: number): EventoCronograma {
    const delWorkshop = this.cronogramaDe(workshopId);
    const nuevo: EventoCronograma = {
      id: this.siguienteTemporal--,
      fkWorkshop: workshopId,
      // Al final del programa.
      orden: delWorkshop.length ? Math.max(...delWorkshop.map((c) => c.orden)) + 1 : 0,
      // Sin textos de relleno: solo los marcadores, hasta que se complete.
      hora: '',
      titulo: '',
      descripcion: '',
      // Sin destacar, como nace en la base de datos.
      color: 'azul',
    };
    this.cambiarEnPantalla((e) => ({ ...e, cronograma: [...e.cronograma, nuevo] }));
    return nuevo;
  }

  actualizarEvento(id: number, cambios: Partial<EventoCronograma>): void {
    this.cambiarEnPantalla((e) => ({
      ...e,
      cronograma: e.cronograma.map((c) => (c.id === id ? { ...c, ...cambios } : c)),
    }));
  }

  quitarEvento(id: number): void {
    this.cambiarEnPantalla((e) => ({ ...e, cronograma: e.cronograma.filter((c) => c.id !== id) }));
  }

  /**
   * Cambia el orden del programa de una edición: `ids` son todos sus eventos,
   * ya en el orden nuevo.
   *
   * Se reparten los mismos valores de `orden` que ya tenían, de menor a mayor,
   * en vez de numerar de nuevo: así solo cambia —y solo cuenta como cambio
   * pendiente— el de los eventos que de verdad se movieron.
   */
  reordenarEventos(workshopId: number, ids: number[]): void {
    const valores = this.cronogramaDe(workshopId)
      .map((c) => c.orden)
      .sort((a, b) => a - b);
    if (valores.length !== ids.length) return;

    // Estrictamente crecientes: dos eventos con el mismo `orden` quedarían
    // empatados y el orden nuevo no se vería.
    for (let i = 1; i < valores.length; i++) {
      valores[i] = Math.max(valores[i], valores[i - 1] + 1);
    }

    const ordenNuevo = new Map(ids.map((id, posicion) => [id, valores[posicion]]));
    this.cambiarEnPantalla((e) => ({
      ...e,
      cronograma: e.cronograma.map((c) => {
        const orden = ordenNuevo.get(c.id);
        return orden === undefined ? c : { ...c, orden };
      }),
    }));
  }

  // ─── Guardado centralizado ────────────────────────────────────────────

  /**
   * Campos obligatorios sin completar entre lo que se va a enviar: todo lo de
   * una tarjeta nueva y, de las demás, lo que cambió. Lo que no se toca no
   * viaja, así que no impide guardar lo demás.
   */
  private readonly porCompletar = computed(() => {
    const servidor = this.servidor();
    // Lo que se va a eliminar no se envía: no tiene que estar completo.
    const fuera = this._porEliminar();
    const local = sinContenidoDe(this.local(), fuera);
    let faltan = 0;
    for (const edicion of local.ediciones) {
      if (fuera.has(edicion.id)) continue;
      const antes = servidor.ediciones.find((w) => w.id === edicion.id);
      // El enlace de la transmisión es opcional, pero si se cambió por uno que
      // no es de YouTube, la API lo rechazaría al guardar.
      if (antes?.enlaceYtb !== edicion.enlaceYtb && errorEnlaceYoutube(edicion.enlaceYtb)) faltan++;
      // El título y el lugar son obligatorios: vaciarlos no se puede guardar.
      for (const campo of ['titulo', 'lugar'] as const) {
        if (antes?.[campo] !== edicion[campo] && edicion[campo].trim().length < MINIMOS_EDICION[campo]) {
          faltan++;
        }
      }
    }
    for (const lista of ['exposiciones', 'talleres', 'cronograma'] as const) {
      for (const item of local[lista] as Entidad[]) {
        const antes = (servidor[lista] as Entidad[]).find((s) => s.id === item.id);
        const campos = antes ? Object.keys(diferencias(antes, item, EDITABLES[lista])) : EDITABLES[lista];
        faltan += incompletos(lista, item, campos);
      }
    }
    return faltan;
  });

  /** La confirmación de siempre al eliminar, ahora antes de guardar. Si solo se oculta, ninguna. */
  private avisoDeEliminacion(): AvisoAntesDeGuardar | null {
    const nombres = this.servidor()
      .ediciones.filter((w) => this._porEliminar().has(w.id))
      .map((w) => w.titulo);
    if (!nombres.length) return null;
    return {
      titulo: nombres.length === 1 ? `¿Eliminar «${nombres[0]}»?` : `¿Eliminar ${nombres.length} ediciones?`,
      mensaje:
        'Se borrarán también sus exposiciones, talleres, inscripciones, cronograma, ' +
        'postulaciones y archivos. No se puede deshacer.',
      elementos: nombres.length > 1 ? nombres : undefined,
      confirmar: 'Eliminar',
    };
  }

  private async persistir(): Promise<void> {
    // Primero lo que se elimina: así no se envía nada de lo que iba a borrarse.
    for (const id of this._porEliminar()) {
      const edicion = this.servidor().ediciones.find((w) => w.id === id);
      if (edicion) {
        await this.enviarBorrado(
          this.http.delete(`${API}/workshops/${id}`),
          `la eliminación de «${edicion.titulo}»`,
        );
        this.olvidarEdicion(id);
      }
      this.desmarcarEliminacion(id);
    }

    await this.guardarOrden();

    for (const edicion of this.local().ediciones) {
      const antes = this.servidor().ediciones.find((w) => w.id === edicion.id);
      if (!antes) continue;
      const cambios = diferencias(antes, edicion, EDITABLES_EDICION);
      if (!Object.keys(cambios).length) continue;

      const actualizada = await this.enviar(
        this.http.patch<Sobre<Workshop>>(`${API}/workshops/${edicion.id}`, cambios),
        `la edición «${edicion.titulo}»`,
      );
      // El ojo no viaja por esta ruta, sino por la de abajo, y la respuesta trae
      // el `estado` guardado: en pantalla se conserva el pendiente. Si no, la
      // respuesta lo pisaba y el ojo pulsado ya no llegaba a enviarse.
      this.confirmar('ediciones', actualizada, { estado: edicion.estado });
    }

    // El ojo, después de los datos: así lo que devuelve el servidor ya los trae.
    for (const edicion of this.local().ediciones) {
      const antes = this.servidor().ediciones.find((w) => w.id === edicion.id);
      if (antes && antes.estado !== edicion.estado) {
        await this.publicar(edicion.id, edicion.estado, edicion.titulo);
      }
    }

    await this.sincronizar('exposiciones', 'exposiciones');
    await this.sincronizar('talleres', 'talleres');
    await this.sincronizar('cronograma', 'cronograma');
  }

  /** Bajas, altas y cambios de una lista, en ese orden. */
  private async sincronizar(clave: Lista, ruta: string): Promise<void> {
    const enServidor = this.servidor()[clave] as Entidad[];
    const enPantalla = this.local()[clave] as Entidad[];

    for (const item of enServidor.filter((s) => !enPantalla.some((l) => l.id === s.id))) {
      await this.enviarBorrado(this.http.delete(`${API}/${ruta}/${item.id}`), descripcionDe(clave, item));
      this.servidor.update((e) => ({ ...e, [clave]: (e[clave] as Entidad[]).filter((x) => x.id !== item.id) }));
    }

    for (const item of enPantalla.filter((l) => l.id < 0)) {
      const creado = await this.enviar(
        this.http.post<Sobre<Entidad>>(`${API}/${ruta}`, elegir(item, ALTA[clave])),
        descripcionDe(clave, item),
      );
      // El id temporal se cambia por el real: si luego falla otra cosa, el
      // reintento lo verá ya creado y no lo duplicará.
      this.local.update((e) => ({
        ...e,
        [clave]: (e[clave] as Entidad[]).map((x) => (x.id === item.id ? creado : x)),
      }));
      this.servidor.update((e) => ({ ...e, [clave]: [...(e[clave] as Entidad[]), creado] }));
      this._idsReales.update((ids) => ({ ...ids, [`${clave}:${item.id}`]: creado.id }));
    }

    for (const item of enPantalla.filter((l) => l.id > 0)) {
      const antes = (this.servidor()[clave] as Entidad[]).find((s) => s.id === item.id);
      if (!antes) continue;
      const cambios = diferencias(antes, item, EDITABLES[clave]);
      if (!Object.keys(cambios).length) continue;

      const actualizado = await this.enviar(
        this.http.patch<Sobre<Entidad>>(`${API}/${ruta}/${item.id}`, cambios),
        descripcionDe(clave, item),
      );
      this.confirmar(clave, actualizado);
    }
  }

  /**
   * El orden viaja entero, con todas las ediciones: la API las numera de nuevo
   * y lo que devuelve pasa a ser lo confirmado.
   */
  private async guardarOrden(): Promise<void> {
    const guardadas = new Map(this.servidor().ediciones.map((w) => [w.id, w.ordenVisual]));
    const enPantalla = this.todasLasEdiciones();
    if (enPantalla.every((w) => guardadas.get(w.id) === w.ordenVisual)) return;

    const numeradas = await this.enviar(
      this.http.patch<Sobre<Pick<Workshop, 'id' | 'ordenVisual'>[]>>(`${API}/workshops/orden`, {
        ids: enPantalla.map((w) => w.id),
      }),
      'el orden de las ediciones',
    );
    for (const { id, ordenVisual } of numeradas) this.fijarCampos('ediciones', id, { ordenVisual });
  }

  private async publicar(id: number, estado: boolean, nombre: string): Promise<void> {
    const actualizada = await this.enviar(
      this.http.patch<Sobre<Workshop>>(`${API}/workshops/${id}/publicacion`, { estado }),
      `${estado ? 'la publicación' : 'la ocultación'} de «${nombre}»`,
    );
    this.fijarCampos('ediciones', id, { estado: actualizada.estado });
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

  /** Como en la base de datos: la edición eliminada se va con todo lo suyo. */
  private olvidarEdicion(id: number): void {
    this.incorporar((e) => ({
      ediciones: e.ediciones.filter((w) => w.id !== id),
      exposiciones: e.exposiciones.filter((x) => x.fkWorkshop !== id),
      talleres: e.talleres.filter((t) => t.fkWorkshop !== id),
      cronograma: e.cronograma.filter((c) => c.fkWorkshop !== id),
    }));
    this.contenidoPedido.delete(id);
  }

  /**
   * Lo que el servidor devolvió pasa a ser lo confirmado y lo que se ve. Con
   * `pendiente`, esos campos vuelven a quedar en pantalla como estaban: son los
   * que aún no se enviaron porque viajan por otra ruta.
   */
  private confirmar(clave: keyof Estado, entidad: Entidad, pendiente: object = {}): void {
    const fijar = (campos: object) => (e: Estado): Estado => ({
      ...e,
      [clave]: (e[clave] as Entidad[]).map((x) => (x.id === entidad.id ? { ...entidad, ...campos } : x)),
    });
    this.incorporar(fijar({}));
    if (Object.keys(pendiente).length) this.cambiarEnPantalla(fijar(pendiente));
  }

  /** Aplica campos ya guardados a las dos copias, sin tocar lo demás pendiente. */
  private fijarCampos(clave: keyof Estado, id: number, campos: object): void {
    this.incorporar((e) => ({
      ...e,
      [clave]: (e[clave] as Entidad[]).map((x) => (x.id === id ? { ...x, ...campos } : x)),
    }));
  }

  /** Lo que llega del servidor entra en las dos copias: no es un cambio pendiente. */
  private incorporar(transformar: (estado: Estado) => Estado): void {
    this.servidor.update(transformar);
    this.local.update(transformar);
  }

  /** Un cambio en pantalla: solo la copia local, a la espera de «Guardar cambios». */
  private cambiarEnPantalla(transformar: (estado: Estado) => Estado): void {
    this.local.update(transformar);
  }
}
