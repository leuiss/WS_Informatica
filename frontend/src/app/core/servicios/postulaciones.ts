import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Convocatoria, EstadoPostulacion, NuevaPostulacion, Postulacion } from '../modelos';
import { API, Sobre, borrar, mensajeDeError, pedir } from './api';
import { CABECERA_CAPTCHA } from '../utilidades/captcha';
import { Workshops } from './workshops';
import { AvisoAntesDeGuardar, Borrador } from './borrador';

/**
 * Postulaciones, contra la API.
 *
 * Enviar es público —cualquiera propone, con o sin sesión—. Verlas exige
 * `postulaciones.ver`: el organizador ve las de todas las ediciones (Tabla
 * RBAC v13), pero solo acepta o rechaza las de su edición vinculada
 * (`postulaciones.gestionar`), y la ventana de cada una solo le enseña los
 * botones donde puede decidir.
 */
@Injectable({ providedIn: 'root' })
export class Postulaciones {
  private readonly http = inject(HttpClient);
  private readonly workshops = inject(Workshops);
  private readonly borrador = inject(Borrador);

  private readonly _lista = signal<Postulacion[]>([]);
  private readonly _cargando = signal(false);
  private readonly _porEliminar = signal<ReadonlyMap<number, Postulacion>>(new Map());

  readonly lista = computed(() => this._lista().filter((p) => !this._porEliminar().has(p.id)));
  readonly cargando = this._cargando.asReadonly();

  constructor() {
    this.borrador.registrar({
      base: () => Object.fromEntries([...this._porEliminar().keys()].map((id) => [`postulacion.${id}`, '1'])),
      actual: () => ({}),
      persistir: () => this.persistir(),
      descartar: () => this._porEliminar.set(new Map()),
      antesDeGuardar: () => this.avisoDeEliminacion(),
    });
  }

  quitar(postulacion: Postulacion): void {
    this._porEliminar.update((pendientes) => new Map(pendientes).set(postulacion.id, postulacion));
  }

  private readonly _convocatoria = signal<Convocatoria | null | undefined>(undefined);

  readonly convocatoria = computed<Convocatoria | null | undefined>(() => {
    const convocatoria = this._convocatoria();
    if (!convocatoria) return convocatoria;
    return this.workshops.obtenerPorId(convocatoria.id) ?? convocatoria;
  });

  readonly convocatoriaAbiertaGuardada = computed(() => {
    const convocatoria = this._convocatoria();
    if (!convocatoria) return false;
    return this.workshops.obtenerPorId(convocatoria.id)
      ? this.workshops.postulacionesAbiertasGuardadas(convocatoria.id)
      : convocatoria.postulacionesAbiertas;
  });

  async cargarConvocatoria(): Promise<void> {
    try {
      this._convocatoria.set(await pedir(this.http.get<Sobre<Convocatoria | null>>(`${API}/postulaciones/convocatoria`)));
    } catch {
      this._convocatoria.set(null);
    }
  }

  /** Envía el formulario público. Queda «pendiente»; eso lo decide el servidor. */
  enviar(datos: NuevaPostulacion, captcha: string): Promise<Postulacion> {
    return pedir(
      this.http.post<Sobre<Postulacion>>(`${API}/postulaciones`, datos, {
        headers: { [CABECERA_CAPTCHA]: captcha },
      }),
    );
  }

  async cargar(): Promise<void> {
    this._cargando.set(true);
    try {
      this._lista.set(await pedir(this.http.get<Sobre<Postulacion[]>>(`${API}/postulaciones`)));
    } finally {
      this._cargando.set(false);
    }
  }

  /** Acepta o rechaza, y deja la lista al día sin volver a pedirla entera. */
  async decidir(id: number, estado: Exclude<EstadoPostulacion, 'pendiente'>): Promise<Postulacion> {
    const actualizada = await pedir(
      this.http.patch<Sobre<Postulacion>>(`${API}/postulaciones/${id}/estado`, { estado }),
    );
    // La respuesta no trae la edición cargada: se conserva la que ya estaba.
    this._lista.update((lista) =>
      lista.map((p) => (p.id === id ? { ...p, ...actualizada, workshop: p.workshop } : p)),
    );
    return actualizada;
  }

  private avisoDeEliminacion(): AvisoAntesDeGuardar | null {
    const nombres = [...this._porEliminar().values()].map((p) => `${p.titulo} · ${p.nombreApellido}`);
    if (!nombres.length) return null;
    return {
      titulo: nombres.length === 1 ? '¿Eliminar esta postulación?' : `¿Eliminar ${nombres.length} postulaciones?`,
      mensaje: 'Se borrarán de la base de datos. No se puede deshacer.',
      elementos: nombres,
      confirmar: 'Eliminar',
    };
  }

  private async persistir(): Promise<void> {
    for (const [id, postulacion] of this._porEliminar()) {
      try {
        await borrar(this.http.delete(`${API}/postulaciones/${id}`));
      } catch (error) {
        throw new Error(
          `No se pudo eliminar la postulación «${postulacion.titulo}»: ${mensajeDeError(error, 'error desconocido')}`,
        );
      }
      this._lista.update((lista) => lista.filter((p) => p.id !== id));
      this._porEliminar.update((pendientes) => {
        const quedan = new Map(pendientes);
        quedan.delete(id);
        return quedan;
      });
    }
  }
}
