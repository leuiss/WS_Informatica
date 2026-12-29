/**
 * Roles de la Tabla RBAC del proyecto.
 *
 * «Visitante» no está aquí a propósito: quien no ha iniciado sesión ya navega
 * como visitante, así que no hace falta asignárselo a nadie. Su acceso lo dan
 * las rutas marcadas con `@Publico()`, que ni siquiera pasan por el guard.
 */
export enum Rol {
  EXPOSITOR = 'expositor',
  TALLERISTA = 'tallerista',
  /**
   * Forma parte de un equipo de la organización previa de su edición
   * (`usuarios.fk_equipo`). No modifica nada del sitio público: solo entra
   * al tablero de su edición y al espacio de su equipo.
   */
  COLABORADOR = 'colaborador',
  ORGANIZADOR = 'organizador',
  ADMINISTRADOR = 'administrador',
}
