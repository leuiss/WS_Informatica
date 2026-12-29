import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatIconModule } from '@angular/material/icon';
import { Workshops } from '../../core/servicios/workshops';
import { Autenticacion } from '../../core/servicios/autenticacion';
import { MarcoMedio } from '../../compartido/marco-medio/marco-medio';
import { Encabezado2 } from '../../compartido/encabezado-2/encabezado-2';
import { Workshop, etiquetaEdicion } from '../../core/modelos';

@Component({
  selector: 'app-ediciones-pasadas',
  imports: [RouterLink, MatIconModule, MarcoMedio, Encabezado2],
  templateUrl: './ediciones-pasadas.html',
  styleUrl: './ediciones-pasadas.scss',
})
export class EdicionesPasadas {
  protected readonly workshops = inject(Workshops);
  protected readonly auth = inject(Autenticacion);

  protected readonly etiquetaEdicion = etiquetaEdicion;

  /**
   * Se pregunta tarjeta a tarjeta: la Tabla RBAC v13 limita al organizador a su
   * edición vinculada, así que en esta pantalla puede editar una portada y
   * ninguna de las demás. El administrador, todas.
   */
  protected puedeEditar(edicion: Workshop): boolean {
    return this.auth.editando() && this.auth.puedeEn('instancia.modificar', edicion.id);
  }
}
