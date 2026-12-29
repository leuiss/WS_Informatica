import { Injectable, LOCALE_ID, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import {
  ETIQUETAS_OCUPACION, EdicionConInscripciones, InscripcionDeTaller, InscripcionWorkshop, NuevaInscripcion,
} from '../modelos';
import { API, Sobre, borrar, mensajeDeError, pedir } from './api';
import { AvisoAntesDeGuardar, Borrador } from './borrador';
import { Workshops } from './workshops';
import { descargarCsv } from '../utilidades/csv';
import { CABECERA_CAPTCHA } from '../utilidades/captcha';
import { formatoEnChile } from '../utilidades/fechas';

/** Una fila de la exportación: la inscripción y el nombre de su edición. */
export interface FilaExportacion {
  edicion: string;
  inscripcion: InscripcionWorkshop;
}

/**
 * Inscripciones a una edición, contra la API.
 *
 * Inscribirse es público, como en los talleres: no hace falta cuenta. Si hay
 * sesión, el token viaja igual, y quien ve las ediciones privadas puede
 * inscribirse también en ellas. Verlas exige `inscripciones.ver` («Ver todas
 * las inscripciones ingresadas»): organizador y administrador, de todas.
 */
@Injectable({ providedIn: 'root' })
export class Inscripciones {
  private readonly http = inject(HttpClient);
  private readonly locale = inject(LOCALE_ID);
  private readonly borrador = inject(Borrador);
  private readonly workshops = inject(Workshops);

  private readonly _ediciones = signal<EdicionConInscripciones[]>([]);
  private readonly _cargando = signal(false);
  private readonly _porEliminar = signal<ReadonlyMap<number, FilaExportacion>>(new Map());

  /** Todas las ediciones, de la última a la primera (`ordenVisual`), con sus inscripciones. */
  readonly ediciones = computed(() => {
    const fuera = this._porEliminar();
    if (!fuera.size) return this._ediciones();
    return this._ediciones().map((edicion) => ({
      ...edicion,
      inscripciones: edicion.inscripciones.filter((i) => !fuera.has(i.id)),
    }));
  });
  readonly cargando = this._cargando.asReadonly();

  private readonly _porEliminarDeTaller = signal<ReadonlyMap<number, InscripcionDeTallerPorEliminar>>(new Map());
  private readonly _eliminadasDeTaller = signal<ReadonlySet<number>>(new Set());

  readonly fueraDeTaller = computed(
    () => new Set([...this._porEliminarDeTaller().keys(), ...this._eliminadasDeTaller()]),
  );

  constructor() {
    this.borrador.registrar({
      base: () => Object.fromEntries([...this._porEliminar().keys()].map((id) => [`inscripcion.${id}`, '1'])),
      actual: () => ({}),
      persistir: () => this.persistir(),
      descartar: () => this._porEliminar.set(new Map()),
      antesDeGuardar: () => this.avisoDeEliminacion(),
    });
    this.borrador.registrar({
      base: () =>
        Object.fromEntries([...this._porEliminarDeTaller().keys()].map((id) => [`inscripcion-taller.${id}`, '1'])),
      actual: () => ({}),
      persistir: () => this.persistirDeTaller(),
      descartar: () => this._porEliminarDeTaller.set(new Map()),
      antesDeGuardar: () => this.avisoDeEliminacionDeTaller(),
    });
  }

  quitar(edicion: string, inscripcion: InscripcionWorkshop): void {
    this._porEliminar.update((pendientes) => new Map(pendientes).set(inscripcion.id, { edicion, inscripcion }));
  }

  quitarDeTaller(taller: { id: number; titulo: string }, inscripcion: InscripcionDeTaller): void {
    this._porEliminarDeTaller.update((pendientes) => new Map(pendientes).set(inscripcion.id, { taller, inscripcion }));
  }

  /** Envía el formulario de inscripción de la edición `workshopId`. */
  enviar(workshopId: number, datos: NuevaInscripcion, captcha: string): Promise<InscripcionWorkshop> {
    return pedir(
      this.http.post<Sobre<InscripcionWorkshop>>(`${API}/workshops/${workshopId}/inscripcion`, datos, {
        headers: { [CABECERA_CAPTCHA]: captcha },
      }),
    );
  }

  async cargar(): Promise<void> {
    this._cargando.set(true);
    try {
      this._ediciones.set(
        await pedir(this.http.get<Sobre<EdicionConInscripciones[]>>(`${API}/workshops/inscripciones`)),
      );
    } finally {
      this._cargando.set(false);
    }
  }

  /** Exporta lo que hay en pantalla, sin volver a pedirlo a la API, como la de usuarios. */
  exportarCsv(filas: FilaExportacion[]): void {
    descargarCsv(
      'inscripciones-workshop.csv',
      ['Edición', 'Nombre y apellido', 'Edad', 'Género', 'Ocupación', 'Fecha de inscripción'],
      filas.map(({ edicion, inscripcion: i }) => [
        edicion, i.nombreApellido, i.edad, i.genero, ETIQUETAS_OCUPACION[i.ocupacion],
        formatoEnChile(i.fechaInscrito, 'dd-MM-yyyy HH:mm', this.locale),
      ]),
    );
  }

  private avisoDeEliminacion(): AvisoAntesDeGuardar | null {
    const nombres = [...this._porEliminar().values()].map(({ edicion, inscripcion }) => `${inscripcion.nombreApellido} · ${edicion}`);
    if (!nombres.length) return null;
    return {
      titulo: nombres.length === 1 ? '¿Eliminar esta inscripción?' : `¿Eliminar ${nombres.length} inscripciones?`,
      mensaje: 'Se borrarán de la base de datos. No se puede deshacer.',
      elementos: nombres,
      confirmar: 'Eliminar',
    };
  }

  private async persistir(): Promise<void> {
    for (const [id, { inscripcion }] of this._porEliminar()) {
      try {
        await borrar(this.http.delete(`${API}/workshops/inscripciones/${id}`));
      } catch (error) {
        throw new Error(
          `No se pudo eliminar la inscripción de ${inscripcion.nombreApellido}: ${mensajeDeError(error, 'error desconocido')}`,
        );
      }
      this._ediciones.update((ediciones) =>
        ediciones.map((edicion) => ({
          ...edicion,
          inscripciones: edicion.inscripciones.filter((i) => i.id !== id),
        })),
      );
      this._porEliminar.update((pendientes) => {
        const quedan = new Map(pendientes);
        quedan.delete(id);
        return quedan;
      });
    }
  }

  private avisoDeEliminacionDeTaller(): AvisoAntesDeGuardar | null {
    const nombres = [...this._porEliminarDeTaller().values()].map(
      ({ taller, inscripcion }) => `${inscripcion.nombreApellido} · ${taller.titulo}`,
    );
    if (!nombres.length) return null;
    return {
      titulo: nombres.length === 1 ? '¿Eliminar esta inscripción al taller?' : `¿Eliminar ${nombres.length} inscripciones al taller?`,
      mensaje: 'Se borrarán de la base de datos y liberarán su cupo. No se puede deshacer.',
      elementos: nombres,
      confirmar: 'Eliminar',
    };
  }

  private async persistirDeTaller(): Promise<void> {
    for (const [id, { taller, inscripcion }] of this._porEliminarDeTaller()) {
      try {
        await borrar(this.http.delete(`${API}/talleres/inscripciones/${id}`));
      } catch (error) {
        throw new Error(
          `No se pudo eliminar la inscripción de ${inscripcion.nombreApellido}: ${mensajeDeError(error, 'error desconocido')}`,
        );
      }
      this.workshops.descontarInscrito(taller.id);
      this._eliminadasDeTaller.update((eliminadas) => new Set(eliminadas).add(id));
      this._porEliminarDeTaller.update((pendientes) => {
        const quedan = new Map(pendientes);
        quedan.delete(id);
        return quedan;
      });
    }
  }
}

interface InscripcionDeTallerPorEliminar {
  taller: { id: number; titulo: string };
  inscripcion: InscripcionDeTaller;
}
