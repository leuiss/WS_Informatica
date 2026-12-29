import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';

/** Qué pregunta la ventana. */
export interface DatosConfirmacion {
  titulo: string;
  mensaje: string;
  /** A quién o a qué afecta la acción, uno por línea. */
  elementos?: string[];
  /** Texto del botón que confirma: el verbo de la acción («Borrar»). */
  confirmar: string;
}

/**
 * Ventana que pide confirmar una acción que no se puede deshacer.
 *
 * Solo el botón de confirmar la cierra con `true`: «Cancelar», la tecla Escape
 * o un clic fuera la cierran sin valor, y eso es cancelar. El foco empieza en
 * «Cancelar», así que un Intro despistado no confirma nada.
 */
@Component({
  selector: 'app-dialogo-confirmacion',
  imports: [MatDialogModule, MatButtonModule],
  templateUrl: './dialogo-confirmacion.html',
  styleUrl: './dialogo-confirmacion.scss',
})
export class DialogoConfirmacion {
  protected readonly datos = inject<DatosConfirmacion>(MAT_DIALOG_DATA);
}
