import { Component, LOCALE_ID, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { Workshops } from '../../core/servicios/workshops';
import { mensajeDeError } from '../../core/servicios/api';
import { etiquetaEdicion } from '../../core/modelos';
import { formatoEnChile } from '../../core/utilidades/fechas';

export type TipoMisActividades = 'talleres' | 'exposiciones';

interface ActividadPropia {
  id: number;
  titulo: string;
  fecha?: string | null;
  workshop: { titulo: string };
}

const TEXTOS: Record<TipoMisActividades, { titulo: string; vacio: string; error: string; ruta: string }> = {
  talleres: {
    titulo: 'Mis talleres',
    vacio: 'No tienes talleres asignados',
    error: 'No se pudieron cargar tus talleres',
    ruta: '/taller',
  },
  exposiciones: {
    titulo: 'Mis exposiciones',
    vacio: 'No tienes exposiciones asignadas',
    error: 'No se pudieron cargar tus exposiciones',
    ruta: '/exposicion',
  },
};

@Component({
  selector: 'app-mis-actividades',
  imports: [RouterLink, MatIconModule],
  templateUrl: './mis-actividades.html',
  styleUrl: './mis-actividades.scss',
})
export class MisActividades {
  readonly tipo = input<TipoMisActividades>('talleres');

  private readonly workshops = inject(Workshops);
  private readonly locale = inject(LOCALE_ID);

  protected readonly actividades = signal<ActividadPropia[] | null>(null);
  protected readonly error = signal('');
  protected readonly textos = computed(() => TEXTOS[this.tipo()]);

  constructor() {
    effect(() => {
      const tipo = this.tipo();
      untracked(() => void this.cargar(tipo));
    });
  }

  protected detalle(actividad: ActividadPropia): string {
    const edicion = etiquetaEdicion(actividad.workshop);
    if (actividad.fecha === undefined) return edicion;
    const fecha = actividad.fecha
      ? formatoEnChile(actividad.fecha, "d 'de' MMMM 'de' y, HH:mm", this.locale)
      : 'Fecha por definir';
    return `${edicion} · ${fecha}`;
  }

  private async cargar(tipo: TipoMisActividades): Promise<void> {
    this.actividades.set(null);
    this.error.set('');
    try {
      this.actividades.set(
        tipo === 'talleres' ? await this.workshops.talleresPropios() : await this.workshops.exposicionesPropias(),
      );
    } catch (error) {
      this.actividades.set([]);
      this.error.set(mensajeDeError(error, TEXTOS[tipo].error));
    }
  }
}
