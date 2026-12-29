import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList, moveItemInArray,
} from '@angular/cdk/drag-drop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Autenticacion } from '../../core/servicios/autenticacion';
import { Borrador } from '../../core/servicios/borrador';
import { Workshops } from '../../core/servicios/workshops';
import { Workshop, etiquetaEdicion } from '../../core/modelos';
import { MarcoMedio } from '../../compartido/marco-medio/marco-medio';

/**
 * «Todas las ediciones», la de «Ediciones pasadas» para quien gestiona: las
 * privadas incluidas y, en modo edición, sobre cada portada, el ojo que la
 * publica u oculta, la papelera que la elimina y, para el administrador, la
 * manija que la arrastra a otro lugar del orden.
 *
 * Nada actúa en el momento: se acumulan como cambios pendientes —varias
 * ediciones a la vez— y se aplican todos con «Guardar cambios», que pide
 * confirmación solo si hay alguna que eliminar.
 */
@Component({
  selector: 'app-admin-ediciones',
  imports: [
    RouterLink, MatButtonModule, MatIconModule, MatTooltipModule, MarcoMedio,
    CdkDropList, CdkDrag, CdkDragHandle,
  ],
  templateUrl: './admin-ediciones.html',
  styleUrl: './admin-ediciones.scss',
})
export class AdminEdiciones {
  protected readonly auth = inject(Autenticacion);
  protected readonly workshops = inject(Workshops);
  protected readonly borrador = inject(Borrador);

  protected readonly etiquetaEdicion = etiquetaEdicion;

  /**
   * El permiso se pregunta por edición, no de una vez: «Sólo de su workshop
   * vinculado» significa que un organizador puede editar una
   * tarjeta de esta pantalla y ninguna de las demás.
   */
  protected puedeEditar(edicion: Workshop): boolean {
    return this.auth.editando() && this.auth.puedeEn('instancia.modificar', edicion.id);
  }

  /** El ojo: en modo edición, y en las ediciones que puede publicar (un organizador, la suya). */
  protected puedePublicar(edicion: Workshop): boolean {
    return this.auth.editando() && this.auth.puedeEn('instancia.publicar', edicion.id);
  }

  /** La papelera: en modo edición, y solo para quien puede eliminar instancias. */
  protected puedeEliminar(): boolean {
    return this.auth.editando() && this.auth.puede('instancia.eliminar');
  }

  /** La manija: en modo edición, y solo para quien puede cambiar el orden (el administrador). */
  protected puedeOrdenar(): boolean {
    return this.auth.editando() && this.auth.puede('instancia.ordenar');
  }

  protected reordenar(arrastre: CdkDragDrop<Workshop[]>): void {
    if (arrastre.previousIndex === arrastre.currentIndex) return;
    const ids = this.workshops.todasLasEdiciones().map((edicion) => edicion.id);
    moveItemInArray(ids, arrastre.previousIndex, arrastre.currentIndex);
    this.workshops.reordenarEdiciones(ids);
  }
}
