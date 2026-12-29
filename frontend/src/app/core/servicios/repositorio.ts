import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ArchivoRepositorio } from '../modelos';
import { API, Sobre, borrar, mensajeDeError, pedir } from './api';
import { AvisoAntesDeGuardar, Borrador } from './borrador';

/**
 * Repositorio digital: los documentos de cada edición, contra la API.
 *
 * Aquí no se sube nada. Los documentos llegan como adjuntos desde el módulo
 * tallerista o el de expositor, y esta vista los reúne con su origen.
 *
 * Borrar pasa por el guardado centralizado, como quitar una tarjeta: la
 * papelera del modo edición quita el archivo de la lista, cada uno suma un
 * cambio, «Descartar» los devuelve y solo «Guardar cambios» los borra, tras
 * confirmarlo, como al eliminar una edición.
 */
@Injectable({ providedIn: 'root' })
export class Repositorio {
  private readonly http = inject(HttpClient);
  private readonly borrador = inject(Borrador);

  private readonly _archivos = signal<ArchivoRepositorio[]>([]);
  private readonly _cargando = signal(false);
  /**
   * Los que la papelera quitó, por id. Se guarda el archivo entero, y no solo
   * el id, para poder nombrarlo si falla al borrarse; y siguen pendientes
   * aunque el filtro de edición deje de cargarlos.
   */
  private readonly _porEliminar = signal<ReadonlyMap<number, ArchivoRepositorio>>(new Map());

  /** Lo que se ve: lo cargado, sin lo quitado a la espera de guardar. */
  readonly archivos = computed(() => this._archivos().filter((a) => !this._porEliminar().has(a.id)));
  readonly cargando = this._cargando.asReadonly();

  constructor() {
    // Basta retratar los archivos quitados: en el servidor siguen y en
    // pantalla ya no. Cada uno es una baja, y suma uno al contador.
    this.borrador.registrar({
      base: () => Object.fromEntries([...this._porEliminar().keys()].map((id) => [`repositorio.${id}`, '1'])),
      actual: () => ({}),
      persistir: () => this.persistir(),
      descartar: () => this._porEliminar.set(new Map()),
      antesDeGuardar: () => this.avisoDeEliminacion(),
    });
  }

  /**
   * Los de todas las ediciones: la página los agrupa en un acordeón por
   * edición, así que no filtra por ninguna (la API sí admite `workshopId`).
   */
  async cargar(): Promise<void> {
    this._cargando.set(true);
    try {
      this._archivos.set(
        await pedir(this.http.get<Sobre<ArchivoRepositorio[]>>(`${API}/repositorio`)),
      );
    } finally {
      this._cargando.set(false);
    }
  }

  /** La papelera: lo quita de la lista; se borra al guardar. */
  quitar(archivo: ArchivoRepositorio): void {
    this._porEliminar.update((pendientes) => new Map(pendientes).set(archivo.id, archivo));
  }

  /**
   * Borrar un archivo no se puede deshacer: antes de guardar se pregunta, como
   * al eliminar una edición. Si no hay ninguno quitado, nada que preguntar.
   */
  private avisoDeEliminacion(): AvisoAntesDeGuardar | null {
    const nombres = [...this._porEliminar().values()].map((a) => `${a.nombre}.${a.extension}`);
    if (!nombres.length) return null;
    return {
      titulo: nombres.length === 1 ? `¿Eliminar «${nombres[0]}»?` : `¿Eliminar ${nombres.length} archivos?`,
      mensaje: 'Se borrarán del repositorio y del servidor. No se puede deshacer.',
      elementos: nombres.length > 1 ? nombres : undefined,
      confirmar: 'Eliminar',
    };
  }

  /** Uno a uno: si uno falla, los ya borrados quedan borrados y el resto, pendiente. */
  private async persistir(): Promise<void> {
    for (const [id, archivo] of this._porEliminar()) {
      try {
        await borrar(this.http.delete(`${API}/archivos/${id}`));
      } catch (error) {
        throw new Error(
          `No se pudo eliminar «${archivo.nombre}.${archivo.extension}»: ${mensajeDeError(error, 'error desconocido')}`,
        );
      }
      this._archivos.update((lista) => lista.filter((a) => a.id !== id));
      this._porEliminar.update((pendientes) => {
        const quedan = new Map(pendientes);
        quedan.delete(id);
        return quedan;
      });
    }
  }
}

/** Dirección de descarga de un archivo. */
export function urlDescarga(id: number): string {
  return `${API}/archivos/${id}/descargar`;
}
