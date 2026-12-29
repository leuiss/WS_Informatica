import { Rol } from './rol.enum';

/**
 * Acciones controladas por la matriz RBAC: una por fila de
 * `documentacion/RBAC_v13.xlsx`, en el mismo orden y bajo el mismo grupo.
 */
export enum Accion {
  // ─── Página de Inicio ───────────────────────────────────────────────
  PAGINA_PRINCIPAL_VER = 'pagina-principal.ver',
  PAGINA_PRINCIPAL_MODIFICAR = 'pagina-principal.modificar',

  // ─── Administración de workshops ────────────────────────────────────
  INSTANCIA_CREAR = 'instancia.crear',
  /** «Ver las ediciones públicas». */
  INSTANCIA_VER = 'instancia.ver',
  /** «Ver las ediciones privadas/ocultas»: sin alcance, el organizador las ve todas. */
  INSTANCIA_VER_OCULTAS = 'instancia.ver-ocultas',
  /** «Modificar el contenido de un workshop»: datos, portada, exposiciones, talleres y cronograma. */
  INSTANCIA_MODIFICAR = 'instancia.modificar',
  /** «Mostrar u ocultar un workshop» (el «ojo»). */
  INSTANCIA_PUBLICAR = 'instancia.publicar',
  INSTANCIA_ELIMINAR = 'instancia.eliminar',
  /** «Abrir o cerrar las inscripciones de un workshop» (`workshops.inscripciones`). */
  INSTANCIA_INSCRIPCIONES = 'instancia.inscripciones',
  /** «Abrir o cerrar las postulaciones de un workshop» (`workshops.postulaciones`). */
  INSTANCIA_POSTULACIONES = 'instancia.postulaciones',
  /** «Postular a un workshop»: abierta a cualquiera, con o sin sesión. */
  INSTANCIA_POSTULAR = 'instancia.postular',
  /** «Inscribirse a un workshop»: abierta a cualquiera, con o sin sesión. */
  INSTANCIA_INSCRIBIRSE = 'instancia.inscribirse',
  /** «Cambiar el orden de los workshops» (`workshops.orden_visual`). */
  INSTANCIA_ORDENAR = 'instancia.ordenar',

  // ─── Administración de Usuarios ─────────────────────────────────────
  USUARIOS_VER = 'usuarios.ver',
  /** «Crear o eliminar usuarios». */
  USUARIOS_CREAR = 'usuarios.crear',
  /** «Modificar rol o información de los usuarios». */
  USUARIOS_MODIFICAR = 'usuarios.modificar',
  /** «Activar o Desactivar un usuario». */
  USUARIOS_ACTIVAR = 'usuarios.activar',
  /** «Asignar un tallerista a un taller». */
  TALLERISTA_ASIGNAR = 'tallerista.asignar',
  /** «Asignar un expositor a una exposición». */
  EXPOSITOR_ASIGNAR = 'expositor.asignar',

  // ─── Módulo de Estadísticas ─────────────────────────────────────────
  ESTADISTICAS_VER = 'estadisticas.ver',

  // ─── Módulo Tallerista ──────────────────────────────────────────────
  TALLERISTA_VER = 'tallerista.ver',
  TALLERISTA_MODIFICAR = 'tallerista.modificar',
  /** «Subir o eliminar archivos del taller». */
  TALLERISTA_ARCHIVOS = 'tallerista.archivos',
  TALLERISTA_DESCARGAR = 'tallerista.descargar',
  TALLERISTA_INSCRIPCIONES_ELIMINAR = 'tallerista.inscripciones-eliminar',
  TALLERISTA_INSCRIPCIONES = 'tallerista.inscripciones',

  // ─── Módulo Expositor ───────────────────────────────────────────────
  EXPOSITOR_VER = 'expositor.ver',
  EXPOSITOR_MODIFICAR = 'expositor.modificar',
  /** «Subir o eliminar archivos de la exposición». */
  EXPOSITOR_ARCHIVOS = 'expositor.archivos',
  EXPOSITOR_DESCARGAR = 'expositor.descargar',
  /** «Participar en la sala en vivo» (preguntar y dar una estrella): abierta a cualquiera, con o sin sesión. */
  EXPOSITOR_VIVO_PARTICIPAR = 'expositor.vivo-participar',
  /** «Abrir o cerrar la sala en vivo de la exposición y moderar sus preguntas». */
  EXPOSITOR_VIVO_GESTIONAR = 'expositor.vivo-gestionar',

  // ─── Repositorio Digital ────────────────────────────────────────────
  REPOSITORIO_VER = 'repositorio.ver',
  REPOSITORIO_DESCARGAR = 'repositorio.descargar',
  /** «Subir o eliminar archivos del repositorio». */
  REPOSITORIO_MODIFICAR = 'repositorio.modificar',

  // ─── Información / logos del header y footer ────────────────────────
  ENCABEZADO_PIE_VER = 'encabezado-pie.ver',
  ENCABEZADO_PIE_MODIFICAR = 'encabezado-pie.modificar',

  // ─── Galería de fotos de un workshop ────────────────────────────────
  GALERIA_VER = 'galeria.ver',
  GALERIA_DESCARGAR = 'galeria.descargar',
  /** «Subir o eliminar fotos de la galería». */
  GALERIA_MODIFICAR = 'galeria.modificar',

  // ─── Módulo Postulaciones ───────────────────────────────────────────
  /** «Ver todas las postulaciones ingresadas»: sin alcance, el organizador las ve todas. */
  POSTULACIONES_VER = 'postulaciones.ver',
  /** «Aceptar o Rechazar postulaciones». */
  POSTULACIONES_GESTIONAR = 'postulaciones.gestionar',
  POSTULACIONES_ELIMINAR = 'postulaciones.eliminar',

  // ─── Módulo Inscripciones ───────────────────────────────────────────
  /** «Ver todas las inscripciones ingresadas» (a las ediciones). */
  INSCRIPCIONES_VER = 'inscripciones.ver',
  INSCRIPCIONES_ELIMINAR = 'inscripciones.eliminar',

  // ─── Organización previa ────────────────────────────────────────────
  /** «Ver el tablero de la organización»: el progreso global y el de cada equipo de una edición. */
  ORGANIZACION_VER = 'organizacion.ver',
  /** «Crear, editar y borrar equipos, y asignarles colaboradores». */
  ORGANIZACION_EQUIPOS = 'organizacion.equipos',
  /** «Entrar al espacio de un equipo»: quiénes lo forman y el detalle de sus tareas. */
  ORGANIZACION_ESPACIO = 'organizacion.espacio',
  /** «Definir las tareas de un equipo»: crearlas, editarlas, fijar su plazo y borrarlas. */
  ORGANIZACION_TAREAS_DEFINIR = 'organizacion.tareas-definir',
  /** «Avanzar las tareas de un equipo»: cambiar su estado y su responsable. */
  ORGANIZACION_TAREAS_AVANZAR = 'organizacion.tareas-avanzar',
  /** «Gestionar los hitos globales»: los plazos comunes a todos los equipos de la edición. */
  ORGANIZACION_HITOS = 'organizacion.hitos',
  /**
   * «Escribir en la conversación global». Leerla va con «Ver el tablero»; la
   * de un equipo, leerla y escribir en ella, con «Entrar al espacio de un equipo».
   */
  ORGANIZACION_CONVERSAR = 'organizacion.conversar',
  /** «Borrar mensajes ajenos». Los propios los borra quien los escribió. */
  ORGANIZACION_MODERAR = 'organizacion.moderar',
}

/**
 * Hasta dónde llega un permiso.
 *
 * Desde la v5 la tabla no es un sí/no por rol: la misma acción alcanza a todo
 * o solo a una parte según quién la ejecute. Por eso cada celda de la matriz
 * guarda un alcance y no un simple booleano.
 */
export enum Alcance {
  /** Sin límite: cualquier edición, cualquier actividad. */
  TODO = 'todo',
  /** «Sólo de su workshop vinculado» (`usuarios.fk_workshop`). */
  EDICION_VINCULADA = 'edicion-vinculada',
  /** «Sólo de su taller» / «sólo de su exposición»: la que tiene asignada. */
  ACTIVIDAD_PROPIA = 'actividad-propia',
  /** «Sólo de su equipo»: el de la organización previa al que pertenece (`usuarios.fk_equipo`). */
  EQUIPO_PROPIO = 'equipo-propio',
}

/** Qué alcance tiene cada rol sobre una acción; ausente = no puede. */
type Celda = Partial<Record<Rol, Alcance>>;

/**
 * Cualquier rol con sesión. Las filas que la tabla abre también al visitante
 * llevan esta celda, pero al visitante no lo representa la matriz: llega por
 * las rutas `@Publico()`, que los guards nunca cierran.
 */
const TODOS: Celda = {
  [Rol.EXPOSITOR]: Alcance.TODO,
  [Rol.TALLERISTA]: Alcance.TODO,
  [Rol.COLABORADOR]: Alcance.TODO,
  [Rol.ORGANIZADOR]: Alcance.TODO,
  [Rol.ADMINISTRADOR]: Alcance.TODO,
};

/** Organizador y administrador, ambos sin límite de edición. */
const GESTION: Celda = {
  [Rol.ORGANIZADOR]: Alcance.TODO,
  [Rol.ADMINISTRADOR]: Alcance.TODO,
};

const SOLO_ADMIN: Celda = { [Rol.ADMINISTRADOR]: Alcance.TODO };

/**
 * El caso más repetido de la tabla: el organizador solo sobre la edición a la que
 * está vinculado; el administrador, sobre todas.
 *
 * Nota 1) de la tabla: «Los usuarios Organizadores están vinculados sólo a una
 * edición de workshop específica, debido a ésto no pueden modificar ediciones
 * anteriores.»
 */
const SU_EDICION: Celda = {
  [Rol.ORGANIZADOR]: Alcance.EDICION_VINCULADA,
  [Rol.ADMINISTRADOR]: Alcance.TODO,
};

/** «Sólo de su taller» para el tallerista, más el organizador de su edición. */
const SU_TALLER: Celda = { [Rol.TALLERISTA]: Alcance.ACTIVIDAD_PROPIA, ...SU_EDICION };

/** «Sólo de su exposición» para el expositor, más el organizador de su edición. */
const SU_EXPOSICION: Celda = { [Rol.EXPOSITOR]: Alcance.ACTIVIDAD_PROPIA, ...SU_EDICION };

/**
 * La organización previa de su edición: el colaborador y el organizador, cada
 * uno en la suya; el administrador, en todas. El público nunca.
 */
const SU_ORGANIZACION: Celda = { [Rol.COLABORADOR]: Alcance.EDICION_VINCULADA, ...SU_EDICION };

/**
 * «Sólo de su equipo» para el colaborador, más el organizador de su edición,
 * que gestiona todos sus equipos sin pertenecer a ninguno.
 */
const SU_EQUIPO: Celda = { [Rol.COLABORADOR]: Alcance.EQUIPO_PROPIO, ...SU_EDICION };

/**
 * Matriz RBAC — transcripción literal de "documentacion/RBAC_v13.xlsx".
 * Es la fuente de verdad compartida por `GuardRoles` y el frontend
 * (`frontend/src/app/core/modelos/rol.modelo.ts`, que dice lo mismo).
 */
export const MATRIZ_RBAC: Record<Accion, Celda> = {
  [Accion.PAGINA_PRINCIPAL_VER]: TODOS,
  [Accion.PAGINA_PRINCIPAL_MODIFICAR]: SOLO_ADMIN,

  [Accion.INSTANCIA_CREAR]: SOLO_ADMIN,
  [Accion.INSTANCIA_VER]: TODOS,
  // La única fila del grupo donde el organizador tiene «Sí» a secas y no
  // «sólo de su workshop vinculado»: ve todas las ocultas, aunque solo pueda
  // modificar la suya.
  [Accion.INSTANCIA_VER_OCULTAS]: GESTION,
  [Accion.INSTANCIA_MODIFICAR]: SU_EDICION,
  [Accion.INSTANCIA_PUBLICAR]: SU_EDICION,
  [Accion.INSTANCIA_ELIMINAR]: SOLO_ADMIN,
  [Accion.INSTANCIA_INSCRIPCIONES]: SU_EDICION,
  [Accion.INSTANCIA_POSTULACIONES]: SU_EDICION,
  // Rutas `@Publico()`: la acción está para que la matriz diga lo mismo que
  // la tabla. Postular exige que la edición tenga las postulaciones abiertas,
  // aunque sea privada (así se reciben propuestas antes de publicarla);
  // inscribirse en una privada, solo quien puede verla.
  [Accion.INSTANCIA_POSTULAR]: TODOS,
  [Accion.INSTANCIA_INSCRIBIRSE]: TODOS,
  [Accion.INSTANCIA_ORDENAR]: SOLO_ADMIN,

  [Accion.USUARIOS_VER]: GESTION,
  [Accion.USUARIOS_CREAR]: SOLO_ADMIN,
  [Accion.USUARIOS_MODIFICAR]: SOLO_ADMIN,
  [Accion.USUARIOS_ACTIVAR]: SOLO_ADMIN,
  [Accion.TALLERISTA_ASIGNAR]: SU_EDICION,
  [Accion.EXPOSITOR_ASIGNAR]: SU_EDICION,

  [Accion.ESTADISTICAS_VER]: GESTION,

  [Accion.TALLERISTA_VER]: TODOS,
  [Accion.TALLERISTA_MODIFICAR]: SU_TALLER,
  [Accion.TALLERISTA_ARCHIVOS]: SU_TALLER,
  [Accion.TALLERISTA_DESCARGAR]: TODOS,
  [Accion.TALLERISTA_INSCRIPCIONES_ELIMINAR]: SOLO_ADMIN,
  [Accion.TALLERISTA_INSCRIPCIONES]: SU_TALLER,

  [Accion.EXPOSITOR_VER]: TODOS,
  [Accion.EXPOSITOR_MODIFICAR]: SU_EXPOSICION,
  [Accion.EXPOSITOR_ARCHIVOS]: SU_EXPOSICION,
  [Accion.EXPOSITOR_DESCARGAR]: TODOS,
  // Rutas `@Publico()`, como postular o inscribirse: cualquiera participa
  // mientras la sala está abierta y puede ver la exposición.
  [Accion.EXPOSITOR_VIVO_PARTICIPAR]: TODOS,
  [Accion.EXPOSITOR_VIVO_GESTIONAR]: SU_EXPOSICION,

  [Accion.REPOSITORIO_VER]: TODOS,
  [Accion.REPOSITORIO_DESCARGAR]: TODOS,
  [Accion.REPOSITORIO_MODIFICAR]: SU_EDICION,

  [Accion.ENCABEZADO_PIE_VER]: TODOS,
  [Accion.ENCABEZADO_PIE_MODIFICAR]: SOLO_ADMIN,

  [Accion.GALERIA_VER]: TODOS,
  [Accion.GALERIA_DESCARGAR]: TODOS,
  [Accion.GALERIA_MODIFICAR]: SU_EDICION,

  // Ver es «Sí» a secas para el organizador: las de todas las ediciones.
  // Decidir, solo sobre las de su edición vinculada.
  [Accion.POSTULACIONES_VER]: GESTION,
  [Accion.POSTULACIONES_GESTIONAR]: SU_EDICION,
  [Accion.POSTULACIONES_ELIMINAR]: SOLO_ADMIN,

  [Accion.INSCRIPCIONES_VER]: GESTION,
  [Accion.INSCRIPCIONES_ELIMINAR]: SOLO_ADMIN,

  // Todos los de la organización de una edición ven su tablero; los equipos y
  // lo que tiene que hacer cada uno lo definen sus organizadores, y cada
  // colaborador avanza las tareas del suyo.
  [Accion.ORGANIZACION_VER]: SU_ORGANIZACION,
  [Accion.ORGANIZACION_EQUIPOS]: SU_EDICION,
  [Accion.ORGANIZACION_ESPACIO]: SU_EQUIPO,
  [Accion.ORGANIZACION_TAREAS_DEFINIR]: SU_EDICION,
  [Accion.ORGANIZACION_TAREAS_AVANZAR]: SU_EQUIPO,
  [Accion.ORGANIZACION_HITOS]: SU_EDICION,
  [Accion.ORGANIZACION_CONVERSAR]: SU_ORGANIZACION,
  [Accion.ORGANIZACION_MODERAR]: SU_EDICION,
};

/** Alcance del rol sobre la acción, o `null` si no la tiene. */
export function alcanceDe(rol: Rol, accion: Accion): Alcance | null {
  return MATRIZ_RBAC[accion]?.[rol] ?? null;
}

/**
 * ¿El rol tiene esta acción, con el alcance que sea?
 *
 * Es la comprobación gruesa que hace `GuardRoles` para cerrar la ruta. Sobre
 * qué edición o qué actividad puede lo decide después el servicio, que es
 * quien conoce el registro (`common/rbac/alcance.ts`).
 */
export function rolPuede(rol: Rol, accion: Accion): boolean {
  return alcanceDe(rol, accion) !== null;
}
