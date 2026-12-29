import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { API, Sobre, mensajeDeError, pedir } from './api';
import { GeneroInscripcion, ModalidadPostulacion, OcupacionInscripcion, Rol } from '../modelos';

export interface EdicionEstadistica {
  id: number;
  titulo: string;
  fecha: string;
  estado: boolean;
  inscripcionesAbiertas: boolean;
  postulacionesAbiertas: boolean;
}

export interface PanelEstadisticas {
  ediciones: EdicionEstadistica[];
  inscripciones: { fkWorkshop: number; genero: GeneroInscripcion; ocupacion: OcupacionInscripcion; cantidad: number }[];
  postulaciones: { fkWorkshop: number; modalidad: ModalidadPostulacion; cantidad: number }[];
  exposiciones: { fkWorkshop: number; cantidad: number }[];
  talleres: { id: number; titulo: string; fkWorkshop: number; inscripcionesAbiertas: boolean }[];
  inscripcionesTaller: { fkTaller: number; genero: GeneroInscripcion; ocupacion: OcupacionInscripcion; cantidad: number }[];
  usuarios: { rol: Rol; fkWorkshop: number | null; estado: boolean; cantidad: number }[];
  archivos: { fkWorkshop: number | null; actividad: 'taller' | 'exposicion' | null; cantidad: number }[];
  fotos: { fkWorkshop: number; cantidad: number }[];
  /** La sala en vivo de cada exposición, también de las que no recibieron nada. */
  vivo: {
    fkExposicion: number; titulo: string; fkWorkshop: number;
    preguntas: number; respondidas: number; estrellas: number;
  }[];
}

@Injectable({ providedIn: 'root' })
export class Estadisticas {
  private readonly http = inject(HttpClient);

  readonly panel = signal<PanelEstadisticas | null>(null);
  readonly cargando = signal(false);
  readonly error = signal('');
  readonly actualizado = signal<Date | null>(null);

  async cargar(): Promise<void> {
    this.cargando.set(true);
    this.error.set('');
    try {
      this.panel.set(await pedir(this.http.get<Sobre<PanelEstadisticas>>(`${API}/estadisticas`)));
      this.actualizado.set(new Date());
    } catch (error) {
      this.error.set(mensajeDeError(error, 'No se pudieron cargar las estadísticas'));
    } finally {
      this.cargando.set(false);
    }
  }
}
