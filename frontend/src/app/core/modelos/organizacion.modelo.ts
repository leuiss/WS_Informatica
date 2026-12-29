/**
 * La organización previa de cada edición: sus equipos de trabajo, quiénes los
 * forman y las tareas de cada uno, con su plazo.
 */

/**
 * Los estados de una tarea. Repiten `ESTADOS_TAREA` de
 * `backend/src/modulos/organizacion/entidades/tarea.entidad.ts`: si cambia
 * uno, cambia el otro.
 */
export const ESTADOS_TAREA = ['pendiente', 'en-curso', 'completada'] as const;
export type EstadoTarea = (typeof ESTADOS_TAREA)[number];

export const ETIQUETAS_ESTADO_TAREA: Readonly<Record<EstadoTarea, string>> = {
  pendiente: 'Pendiente',
  'en-curso': 'En curso',
  completada: 'Completada',
};

/** Repite `MAXIMO_EQUIPOS` de `backend/src/modulos/organizacion/entidades/equipo.entidad.ts`. */
export const MAXIMO_EQUIPOS = 8;

/**
 * Caracteres de lo que se escribe a mano: repiten los `@Length` y `@MaxLength`
 * de los DTO de `backend/src/modulos/organizacion/dto/`. Si cambia uno, cambia el otro.
 */
export const MINIMOS_EQUIPO = { nombre: 2 } as const;
export const MAXIMOS_EQUIPO = { nombre: 40, descripcion: 300 } as const;
export const MINIMOS_TAREA = { titulo: 2 } as const;
export const MAXIMOS_TAREA = { titulo: 80, descripcion: 500 } as const;
export const MINIMOS_HITO = { titulo: 2 } as const;
export const MAXIMOS_HITO = { titulo: 60, descripcion: 200 } as const;

/** Repite `MAXIMO_HITOS` de `backend/src/modulos/organizacion/entidades/hito.entidad.ts`. */
export const MAXIMO_HITOS = 12;

/** Un plazo común a toda la organización de una edición: lo ven todos los de ella. */
export interface HitoOrganizacion {
  id: number;
  titulo: string;
  descripcion: string | null;
  /** El día del hito: «2026-10-01», en hora de Chile. */
  fecha: string;
}

/** Un colaborador de un equipo: lo ven el propio equipo y quienes lo gestionan. */
export interface IntegranteEquipo {
  id: number;
  nombreApellido: string;
  /** Cuenta activa. */
  estado: boolean;
}

/**
 * Una tarea. De un equipo ajeno llegan solo título, estado y plazo: la
 * descripción, el responsable y cuándo se completó, solo al propio equipo y a
 * quienes lo gestionan.
 */
export interface TareaEquipo {
  id: number;
  titulo: string;
  estado: EstadoTarea;
  /** El día en que tiene que estar completada: «2026-10-15», en hora de Chile. */
  plazo: string;
  /** El hito global al que contribuye, o `null`: lo ve toda la organización. */
  fkHito: number | null;
  descripcion?: string | null;
  fkResponsable?: number | null;
  fechaCompletada?: string | null;
}

export interface EquipoOrganizacion {
  id: number;
  nombre: string;
  descripcion: string | null;
  /** Cuántos colaboradores lo forman. */
  miembros: number;
  /** Quiénes: solo llega a quien puede entrar en su espacio. */
  integrantes?: IntegranteEquipo[];
  tareas: TareaEquipo[];
}

/** Un colaborador de la edición con su equipo: solo llega a quien los asigna. */
export interface ColaboradorEdicion extends IntegranteEquipo {
  fkEquipo: number | null;
}

/** Respuesta de `GET /api/organizacion/ediciones/:id`. */
export interface TableroOrganizacion {
  edicion: { id: number; titulo: string; fecha: string };
  /** Del más cercano al más lejano. */
  hitos: HitoOrganizacion[];
  equipos: EquipoOrganizacion[];
  colaboradores?: ColaboradorEdicion[];
}

/** Un equipo como lo guarda la pantalla: con su edición, y sin sus tareas, que van aparte. */
export interface Equipo extends Omit<EquipoOrganizacion, 'tareas'> {
  fkWorkshop: number;
}

/** Una tarea como la guarda la pantalla: con su equipo. */
export interface Tarea extends TareaEquipo {
  fkEquipo: number;
}

/** Repiten `MAXIMO_TEXTO_MENSAJE` y `MENSAJES_POR_LECTURA` del backend. */
export const MAXIMO_TEXTO_MENSAJE = 1000;
export const MENSAJES_POR_LECTURA = 100;

/** Un mensaje de la conversación global o de la de un equipo. */
export interface MensajeConversacion {
  id: number;
  texto: string;
  fechaCreado: string;
  fkEquipo: number | null;
  /** `null` si su cuenta se borró. */
  autor: { id: number; nombreApellido: string; rol: string } | null;
}

/** Repite `MAXIMO_ARCHIVOS_EQUIPO` del backend: archivos que caben en el espacio de un equipo. */
export const MAXIMO_ARCHIVOS_EQUIPO = 30;

/** Un archivo del espacio de un equipo. */
export interface ArchivoDeEquipo {
  id: number;
  nombre: string;
  extension: string;
  pesoBytes: number;
  fechaCreado: string;
  fkEquipo: number;
  /** `null` si su cuenta se borró. */
  subidoPor: { id: number; nombreApellido: string } | null;
}

/** Un hito como lo guarda la pantalla: con su edición. */
export interface Hito extends HitoOrganizacion {
  fkWorkshop: number;
}

/** Cómo va un hito: las tareas que apuntan a él, de todos los equipos. */
export interface ProgresoHito {
  total: number;
  completadas: number;
  porcentaje: number;
  /** Tiene tareas y están todas completadas. */
  cumplido: boolean;
  /** Pasó su día sin estar cumplido. */
  vencido: boolean;
}

export function progresoDeHito(
  hito: Pick<HitoOrganizacion, 'id' | 'fecha'>,
  tareas: readonly Pick<TareaEquipo, 'estado' | 'fkHito'>[],
  hoy: string,
): ProgresoHito {
  const suyas = tareas.filter((tarea) => tarea.fkHito === hito.id);
  const completadas = suyas.filter((tarea) => tarea.estado === 'completada').length;
  const cumplido = suyas.length > 0 && completadas === suyas.length;
  return {
    total: suyas.length,
    completadas,
    porcentaje: suyas.length ? Math.round((completadas / suyas.length) * 100) : 0,
    cumplido,
    vencido: !cumplido && !!hito.fecha && hito.fecha < hoy,
  };
}

/** Un colaborador como lo guarda la pantalla: con su edición. */
export interface Colaborador extends ColaboradorEdicion {
  fkWorkshop: number;
}

/** Cómo va un equipo, o toda la organización: se calcula, no se guarda. */
export interface Progreso {
  total: number;
  completadas: number;
  enCurso: number;
  /** Las que pasaron su plazo sin completarse. */
  atrasadas: number;
  /** Completadas sobre el total, de 0 a 100. Sin tareas, 0. */
  porcentaje: number;
  /** El plazo más cercano de lo que falta, de hoy en adelante; `null` si no queda ninguno. */
  proximoPlazo: string | null;
}

/**
 * ¿Pasó su plazo sin completarse? El día del plazo todavía no está atrasada.
 * `hoy` es la fecha de Chile, como el plazo: «2026-10-15» (`hoyEnChile`).
 */
export function estaAtrasada(tarea: Pick<TareaEquipo, 'estado' | 'plazo'>, hoy: string): boolean {
  return tarea.estado !== 'completada' && !!tarea.plazo && tarea.plazo < hoy;
}

export function progresoDe(tareas: readonly Pick<TareaEquipo, 'estado' | 'plazo'>[], hoy: string): Progreso {
  const completadas = tareas.filter((tarea) => tarea.estado === 'completada').length;
  const proximos = tareas
    .filter((tarea) => tarea.estado !== 'completada' && !!tarea.plazo && tarea.plazo >= hoy)
    .map((tarea) => tarea.plazo)
    .sort();
  return {
    total: tareas.length,
    completadas,
    enCurso: tareas.filter((tarea) => tarea.estado === 'en-curso').length,
    atrasadas: tareas.filter((tarea) => estaAtrasada(tarea, hoy)).length,
    porcentaje: tareas.length ? Math.round((completadas / tareas.length) * 100) : 0,
    proximoPlazo: proximos[0] ?? null,
  };
}

/** Un plazo que la API acepta: un día con un año de cuatro cifras («2026-10-15»). */
export function esPlazoValido(plazo: string | null | undefined): boolean {
  if (!plazo || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(plazo)) return false;
  const [anio, mes, dia] = plazo.split('-').map(Number);
  const fecha = new Date(Date.UTC(anio, mes - 1, dia));
  return fecha.getUTCFullYear() === anio && fecha.getUTCMonth() === mes - 1 && fecha.getUTCDate() === dia;
}
