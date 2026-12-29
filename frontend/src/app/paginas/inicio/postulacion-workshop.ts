import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Autenticacion } from '../../core/servicios/autenticacion';
import { Postulaciones } from '../../core/servicios/postulaciones';
import { Workshops } from '../../core/servicios/workshops';
import { etiquetaEdicion } from '../../core/modelos';

/**
 * La invitación a postular, al final de la página de inicio: el estado
 * de la convocatoria, el título y, en su panel, «Postular» y —en modo
 * edición— el botón que abre o cierra las postulaciones. Apunta a la última
 * edición (`ordenVisual`), aunque sea privada.
 */
@Component({
  selector: 'app-postulacion-workshop',
  imports: [RouterLink, MatButtonModule, MatTooltipModule],
  templateUrl: './postulacion-workshop.html',
  styleUrl: './postulacion-workshop.scss',
})
export class PostulacionWorkshop {
  private readonly auth = inject(Autenticacion);
  private readonly servicio = inject(Workshops);
  private readonly postulaciones = inject(Postulaciones);

  protected readonly edicion = this.postulaciones.convocatoria;

  protected readonly abiertas = computed(() => !!this.edicion()?.postulacionesAbiertas);

  protected readonly nombre = computed(() => {
    const edicion = this.edicion();
    return edicion ? etiquetaEdicion(edicion) : 'próximo workshop';
  });

  /** Fila propia de la tabla: «Abrir o cerrar las postulaciones de un workshop». */
  protected readonly puedeAlternarPostulaciones = computed(() => {
    const edicion = this.edicion();
    return !!edicion && this.auth.editando() && this.auth.puedeEn('instancia.postulaciones', edicion.id)
      && !!this.servicio.obtenerPorId(edicion.id);
  });

  constructor() {
    void this.postulaciones.cargarConvocatoria();
  }

  /**
   * «Cerrar Postulaciones» / «Abrir Postulaciones». Como el resto de la
   * página, se aplica al guardar; mientras, «Postular» ya se ve como quedará.
   */
  protected alternarPostulaciones(): void {
    const edicion = this.edicion();
    if (!edicion) return;
    this.servicio.actualizarEdicion(edicion.id, { postulacionesAbiertas: !edicion.postulacionesAbiertas });
  }
}
