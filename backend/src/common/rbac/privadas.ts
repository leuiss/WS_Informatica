import { UsuarioAutenticado } from '../decoradores/usuario-actual.decorador';
import { Accion, rolPuede } from '../enums/accion.enum';

/**
 * ¿Puede esta persona ver ediciones privadas y su contenido?
 *
 * Fila «Ver las ediciones privadas/ocultas» de la Tabla RBAC v13: organizadores
 * y administradores, y —a diferencia de casi todo lo demás del organizador—
 * **sin** limitarse a su edición vinculada. Ver todas las ocultas es una cosa;
 * modificarlas, otra, y de eso se ocupa `puedeEnEdicion`.
 *
 * En las rutas públicas `usuario` solo existe si la petición trajo un token
 * válido.
 */
export function puedeVerPrivadas(usuario: UsuarioAutenticado | undefined): boolean {
  return !!usuario && rolPuede(usuario.rol, Accion.INSTANCIA_VER_OCULTAS);
}
