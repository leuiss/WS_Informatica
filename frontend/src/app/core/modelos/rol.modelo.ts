/**
 * Roles definidos en la Tabla RBAC del proyecto.
 *
 * «Visitante» no es uno de ellos: quien no inicia sesión ya navega como tal,
 * de modo que no hay nada que asignarle. En el servicio de sesión eso se
 * representa con `rol() === null`.
 */
export type Rol =
  | 'expositor'
  | 'tallerista'
  | 'colaborador'
  | 'organizador'
  | 'administrador';

export const ROLES: { valor: Rol; etiqueta: string }[] = [
  { valor: 'expositor', etiqueta: 'Expositor' },
  { valor: 'tallerista', etiqueta: 'Tallerista' },
  // Forma parte de un equipo de la organización previa de su edición: no
  // modifica nada del sitio público.
  { valor: 'colaborador', etiqueta: 'Colaborador' },
  { valor: 'organizador', etiqueta: 'Organizador' },
  { valor: 'administrador', etiqueta: 'Administrador' },
];

/**
 * Acciones controladas por la matriz RBAC: una por fila de
 * `documentacion/RBAC_v13.xlsx`, en el mismo orden. Copia literal de
 * `Accion` en `backend/src/common/enums/accion.enum.ts`.
 */
export type Accion =
  // Página de Inicio
  | 'pagina-principal.ver'
  | 'pagina-principal.modificar'
  // Administración de workshops
  | 'instancia.crear'
  | 'instancia.ver'
  | 'instancia.ver-ocultas'
  | 'instancia.modificar'
  | 'instancia.publicar'
  | 'instancia.eliminar'
  | 'instancia.inscripciones'
  | 'instancia.postulaciones'
  | 'instancia.postular'
  | 'instancia.inscribirse'
  | 'instancia.ordenar'
  // Administración de Usuarios
  | 'usuarios.ver'
  | 'usuarios.crear'
  | 'usuarios.modificar'
  | 'usuarios.activar'
  | 'tallerista.asignar'
  | 'expositor.asignar'
  // Módulo de Estadísticas
  | 'estadisticas.ver'
  // Módulo Tallerista
  | 'tallerista.ver'
  | 'tallerista.modificar'
  | 'tallerista.archivos'
  | 'tallerista.descargar'
  | 'tallerista.inscripciones-eliminar'
  | 'tallerista.inscripciones'
  // Módulo Expositor
  | 'expositor.ver'
  | 'expositor.modificar'
  | 'expositor.archivos'
  | 'expositor.descargar'
  | 'expositor.vivo-participar'
  | 'expositor.vivo-gestionar'
  // Repositorio Digital
  | 'repositorio.ver'
  | 'repositorio.descargar'
  | 'repositorio.modificar'
  // Información / logos del header y footer
  | 'encabezado-pie.ver'
  | 'encabezado-pie.modificar'
  // Galería de fotos de un workshop
  | 'galeria.ver'
  | 'galeria.descargar'
  | 'galeria.modificar'
  // Módulo Postulaciones
  | 'postulaciones.ver'
  | 'postulaciones.gestionar'
  | 'postulaciones.eliminar'
  // Módulo Inscripciones
  | 'inscripciones.ver'
  | 'inscripciones.eliminar'
  // Organización previa
  | 'organizacion.ver'
  | 'organizacion.equipos'
  | 'organizacion.espacio'
  | 'organizacion.tareas-definir'
  | 'organizacion.tareas-avanzar'
  | 'organizacion.hitos'
  | 'organizacion.conversar'
  | 'organizacion.moderar';

/**
 * Hasta dónde llega un permiso.
 *
 * Desde la v5 la tabla no es un sí/no por rol: la misma acción alcanza a todo
 * o solo a una parte según quién la ejecute. Copia literal de `Alcance` en
 * `backend/src/common/enums/accion.enum.ts`.
 */
export type Alcance = 'todo' | 'edicion-vinculada' | 'actividad-propia' | 'equipo-propio';

/** Qué alcance tiene cada rol sobre una acción; ausente = no puede. */
export type Celda = Partial<Record<Rol, Alcance>>;

/** Cualquier rol con sesión; lo público no depende de la matriz. */
const TODOS: Celda = {
  expositor: 'todo',
  tallerista: 'todo',
  colaborador: 'todo',
  organizador: 'todo',
  administrador: 'todo',
};

/** Organizador y administrador, ambos sin límite de edición. */
const GESTION: Celda = { organizador: 'todo', administrador: 'todo' };

const SOLO_ADMIN: Celda = { administrador: 'todo' };

/**
 * «Sólo de su workshop vinculado»: el caso más repetido de la tabla.
 *
 * Nota 1) de la tabla: «Los usuarios Organizadores están vinculados sólo a una
 * edición de workshop específica, debido a ésto no pueden modificar ediciones
 * anteriores.»
 */
const SU_EDICION: Celda = { organizador: 'edicion-vinculada', administrador: 'todo' };

/** «Sólo de su taller», más el organizador de su edición. */
const SU_TALLER: Celda = { tallerista: 'actividad-propia', ...SU_EDICION };

/** «Sólo de su exposición», más el organizador de su edición. */
const SU_EXPOSICION: Celda = { expositor: 'actividad-propia', ...SU_EDICION };

/** La organización previa de su edición: el colaborador y el organizador, cada uno en la suya. */
const SU_ORGANIZACION: Celda = { colaborador: 'edicion-vinculada', ...SU_EDICION };

/** «Sólo de su equipo» para el colaborador, más el organizador de su edición. */
const SU_EQUIPO: Celda = { colaborador: 'equipo-propio', ...SU_EDICION };

/**
 * Matriz RBAC — transcripción literal de "documentacion/RBAC_v13.xlsx".
 * Tiene que decir exactamente lo mismo que `MATRIZ_RBAC` del backend.
 */
export const MATRIZ_RBAC: Record<Accion, Celda> = {
  'pagina-principal.ver':        TODOS,
  'pagina-principal.modificar':  SOLO_ADMIN,

  'instancia.crear':             SOLO_ADMIN,
  'instancia.ver':               TODOS,
  // La única fila del grupo donde el organizador tiene «Sí» a secas: ve todas
  // las ocultas, aunque solo pueda modificar la suya
  'instancia.ver-ocultas':       GESTION,
  'instancia.modificar':         SU_EDICION,
  // «Mostrar u ocultar» una edición (el ojo)
  'instancia.publicar':          SU_EDICION,
  'instancia.eliminar':          SOLO_ADMIN,
  'instancia.inscripciones':     SU_EDICION,
  'instancia.postulaciones':     SU_EDICION,
  // Abiertas a cualquiera, con o sin sesión: las rutas son públicas y las
  // acciones solo están para que la matriz diga lo mismo que la tabla
  'instancia.postular':          TODOS,
  'instancia.inscribirse':       TODOS,
  'instancia.ordenar':           SOLO_ADMIN,

  'usuarios.ver':                GESTION,
  'usuarios.crear':              SOLO_ADMIN,
  'usuarios.modificar':          SOLO_ADMIN,
  'usuarios.activar':            SOLO_ADMIN,
  'tallerista.asignar':          SU_EDICION,
  'expositor.asignar':           SU_EDICION,

  'estadisticas.ver':            GESTION,

  'tallerista.ver':              TODOS,
  'tallerista.modificar':        SU_TALLER,
  'tallerista.archivos':         SU_TALLER,
  'tallerista.descargar':        TODOS,
  'tallerista.inscripciones-eliminar': SOLO_ADMIN,
  'tallerista.inscripciones':    SU_TALLER,

  'expositor.ver':               TODOS,
  'expositor.modificar':         SU_EXPOSICION,
  'expositor.archivos':          SU_EXPOSICION,
  'expositor.descargar':         TODOS,
  // La sala en vivo: participar es público (como postular); abrirla, cerrarla
  // y moderar sus preguntas, la persona asignada y el organizador de su edición
  'expositor.vivo-participar':   TODOS,
  'expositor.vivo-gestionar':    SU_EXPOSICION,

  'repositorio.ver':             TODOS,
  'repositorio.descargar':       TODOS,
  'repositorio.modificar':       SU_EDICION,

  // «Información y logos del header y footer»
  'encabezado-pie.ver':          TODOS,
  'encabezado-pie.modificar':    SOLO_ADMIN,

  'galeria.ver':                 TODOS,
  'galeria.descargar':           TODOS,
  'galeria.modificar':           SU_EDICION,

  // Ver es «Sí» a secas para el organizador: las de todas las ediciones.
  // Aceptar o rechazar, solo las de su edición vinculada
  'postulaciones.ver':           GESTION,
  'postulaciones.gestionar':     SU_EDICION,
  'postulaciones.eliminar':      SOLO_ADMIN,

  'inscripciones.ver':           GESTION,
  'inscripciones.eliminar':      SOLO_ADMIN,

  // Todos los de la organización de una edición ven su tablero; los equipos y
  // sus tareas los definen sus organizadores, y cada colaborador avanza las del suyo
  'organizacion.ver':            SU_ORGANIZACION,
  'organizacion.equipos':        SU_EDICION,
  'organizacion.espacio':        SU_EQUIPO,
  'organizacion.tareas-definir': SU_EDICION,
  'organizacion.tareas-avanzar': SU_EQUIPO,
  'organizacion.hitos':          SU_EDICION,
  // Leer la global va con «ver»; la de un equipo, con «espacio»
  'organizacion.conversar':      SU_ORGANIZACION,
  'organizacion.moderar':        SU_EDICION,
};

/** Alcance del rol sobre la acción, o `null` si no la tiene. */
export function alcanceDe(rol: Rol, accion: Accion): Alcance | null {
  return MATRIZ_RBAC[accion][rol] ?? null;
}
