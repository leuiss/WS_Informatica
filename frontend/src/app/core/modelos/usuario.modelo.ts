import { Rol } from './rol.modelo';
import { LARGO_FONO, LARGO_NOMBRE_APELLIDO, MAXIMO_CORREO } from '../utilidades/contacto';

/** Una fila de `usuarios`, tal como la devuelve la API. */
export interface Usuario {
  id: number;
  nombreApellido: string;
  rol: Rol;
  correo: string;
  fono: string | null;
  /** Cuenta activa. Desactivada, la persona no puede iniciar sesión. */
  estado: boolean;
  /**
   * Edición a la que está vinculada (`usuarios.fk_workshop`), o `null`.
   *
   * Es lo que delimita al organizador en la Tabla RBAC v13: «sólo de su
   * workshop vinculado». A un tallerista o un expositor no le da permisos,
   * pero solo se le asignan talleres o exposiciones de esa edición. En el
   * administrador es siempre `null`.
   */
  fkWorkshop: number | null;
  /**
   * Equipo de la organización previa al que pertenece (`usuarios.fk_equipo`),
   * o `null`. Solo lo tiene un colaborador, y uno solo a la vez.
   */
  fkEquipo: number | null;
  /** Ese equipo con su nombre: lo trae el listado de cuentas, para la tabla. */
  equipo?: { id: number; nombre: string } | null;
}

/**
 * Lo que la API enseña en público de un expositor o tallerista: nunca su
 * correo personal, su teléfono ni su rol.
 */
export type Persona = Pick<Usuario, 'id' | 'nombreApellido'>;

/**
 * Caracteres que admite cada dato de una cuenta al editarlo en
 * `/admin/usuarios`. Repiten los `@Length` de
 * `backend/src/modulos/usuarios/dto/crear-usuario.dto.ts`: si cambia uno,
 * cambia el otro. El teléfono es opcional; el mínimo vale solo si se escribe.
 */
export const MINIMOS_USUARIO = { nombreApellido: LARGO_NOMBRE_APELLIDO.minimo, fono: LARGO_FONO.minimo } as const;
export const MAXIMOS_USUARIO = {
  nombreApellido: LARGO_NOMBRE_APELLIDO.maximo, fono: LARGO_FONO.maximo, correo: MAXIMO_CORREO,
} as const;

/** Datos de texto de una cuenta que se editan en su celda. */
export type DatoUsuario = keyof typeof MINIMOS_USUARIO;

/**
 * Por qué no se podría guardar la edición vinculada de una cuenta, o `null`.
 * Un colaborador la necesita: es la de la organización en la que trabaja. Lo
 * repite `asegurarEdicionDeColaborador` del backend.
 */
export function errorEdicionUsuario(usuario: Pick<Usuario, 'rol' | 'fkWorkshop'>): string | null {
  return usuario.rol === 'colaborador' && usuario.fkWorkshop === null
    ? 'Un colaborador necesita una edición vinculada'
    : null;
}

/** Cómo empieza el aviso cuando el dato se queda corto. */
const AVISO_CORTO: Record<DatoUsuario, string> = {
  nombreApellido: 'El nombre y apellido necesita',
  fono: 'El teléfono necesita',
};

/**
 * Por qué no sirve lo escrito en un dato, o `null` si sirve. Lo usan el
 * resaltado de la celda y el guardado centralizado, que no deja guardar
 * mientras quede alguno así: la API lo rechazaría. El teléfono vacío vale: se borra.
 */
export function errorDatoUsuario(dato: DatoUsuario, valor: string | null): string | null {
  const texto = (valor ?? '').trim();
  if (dato === 'fono' && !texto) return null;
  const minimo = MINIMOS_USUARIO[dato];
  return texto.length < minimo ? `${AVISO_CORTO[dato]} al menos ${minimo} caracteres` : null;
}
