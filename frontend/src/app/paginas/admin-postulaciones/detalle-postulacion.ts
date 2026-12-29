import { Component, inject, signal } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Autenticacion } from '../../core/servicios/autenticacion';
import {
  EstadoPostulacion, Postulacion, etiquetaEstado, etiquetaModalidad,
} from '../../core/modelos';

/** Lo que devuelve la ventana: la decisión tomada, o nada si se cerró. */
export type DecisionPostulacion = Exclude<EstadoPostulacion, 'pendiente'>;

/**
 * La postulación tal como la envió quien postula, en una ventana y de solo
 * lectura, con los dos botones que resuelven la revisión.
 *
 * Los campos van en `readonly` y no en `disabled` a propósito: así se leen con
 * el color normal del texto y se pueden copiar —el correo, sobre todo—, que es
 * justo lo que hace falta para responderle.
 */
@Component({
  selector: 'app-detalle-postulacion',
  imports: [MatDialogModule, MatButtonModule, MatIconModule],
  templateUrl: './detalle-postulacion.html',
  styleUrl: './detalle-postulacion.scss',
})
export class DetallePostulacion {
  protected readonly postulacion = inject<Postulacion>(MAT_DIALOG_DATA);
  private readonly ventana = inject(MatDialogRef<DetallePostulacion, DecisionPostulacion>);
  private readonly auth = inject(Autenticacion);

  protected readonly etiquetaEstado = etiquetaEstado;
  protected readonly etiquetaModalidad = etiquetaModalidad;

  /** Se bloquean los dos botones mientras la decisión viaja a la API. */
  protected readonly decidiendo = signal(false);

  /**
   * «Aceptar o Rechazar postulaciones» es «sólo de su workshop vinculado»: el
   * organizador ve las de todas las ediciones, pero solo decide sobre las suyas.
   */
  protected readonly puedeDecidir = this.auth.puedeEn(
    'postulaciones.gestionar',
    this.postulacion.fkWorkshop,
  );

  protected decidir(estado: DecisionPostulacion): void {
    this.decidiendo.set(true);
    this.ventana.close(estado);
  }
}
