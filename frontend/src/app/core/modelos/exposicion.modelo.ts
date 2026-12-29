import { Archivo } from './archivo.modelo';

/**
 * Una fila de `exposiciones`.
 *
 * Es también la tarjeta de la sección «Expositores»: `nomExpositores`,
 * `organizacion`, `descripcion` e `imgExpositor1` son lo que se muestra en
 * esa tarjeta, y el resto corresponde a la página de detalle.
 */
export interface Exposicion {
  id: number;
  fkWorkshop: number;
  /**
   * Cuenta de expositor asignada, o `null`. Es opcional y solo da permisos:
   * esa persona puede afinar la información y subir sus documentos.
   */
  fkExpositor: number | null;
  /** Nombre de quien expone —o de los dos, sin formato fijo—, tal como se muestra. */
  nomExpositores: string;
  titulo: string;
  /** Empresa, institución o «Tesista». */
  organizacion: string;
  /** El «pequeño contexto» de la tarjeta y de su página. */
  descripcion: string;
  etiquetas: string[];
  /** Contacto público, o `null` si aún no se conoce. */
  correo: string | null;
  fono: string | null;
  imgExpositor1: string | null;
  /**
   * Segunda foto, para cuando la dan dos personas. Solo visual: el encargado
   * (`fkExpositor`) sigue siendo uno.
   */
  imgExpositor2: string | null;
  /** Archivos adjuntos (`archivos.fk_exposicion`). */
  documentos: Archivo[];
  /**
   * La sala en vivo (preguntas y estrellas del público), abierta o cerrada.
   * No viaja en el guardado del modo edición: se abre y se cierra al momento,
   * desde el panel «Preguntas en vivo» de la página de la exposición.
   */
  salaAbierta: boolean;
  fechaCreado: string;
  fechaModificado: string;
}

export interface ExposicionPropia extends Exposicion {
  workshop: { id: number; titulo: string; fecha: string };
}

/**
 * Caracteres mínimos de lo que se escribe a mano en una exposición. Repiten
 * los de `@Length` en `backend/src/modulos/expositores/dto/crear-exposicion.dto.ts`:
 * por debajo la API rechazaría el guardado, así que el modo edición no deja
 * enviarlo. Si cambia uno, cambia el otro.
 */
export const MINIMOS_EXPOSICION = {
  nomExpositores: 2,
  organizacion: 2,
  titulo: 4,
  descripcion: 2,
} as const;

/**
 * Caracteres máximos: los de `@Length` en el mismo DTO. Aquí no se resalta
 * nada: el campo directamente no deja escribir más.
 */
export const MAXIMOS_EXPOSICION = {
  nomExpositores: 50,
  organizacion: 50,
  titulo: 45,
  descripcion: 100,
  etiquetas: 5,
  etiqueta: 25,
} as const;
