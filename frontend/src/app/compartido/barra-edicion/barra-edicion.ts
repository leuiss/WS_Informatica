import { Component, ElementRef, effect, inject, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { firstValueFrom } from 'rxjs';
import { Autenticacion } from '../../core/servicios/autenticacion';
import { BloqueoEdicion } from '../../core/servicios/bloqueo-edicion';
import { Borrador } from '../../core/servicios/borrador';
import {
  DatosConfirmacion, DialogoConfirmacion,
} from '../dialogo-confirmacion/dialogo-confirmacion';

/**
 * Barra fija abajo, con el modo edición activo: concentra el guardado de
 * todos los cambios en un solo botón. Su pareja, la cinta de arriba que avisa
 * de que se está editando, es `CintaEdicion`, en esta misma carpeta.
 */
@Component({
  selector: 'app-barra-edicion',
  imports: [MatButtonModule, MatIconModule],
  templateUrl: './barra-edicion.html',
  styleUrl: './barra-edicion.scss',
})
export class BarraEdicion {
  protected readonly auth = inject(Autenticacion);
  protected readonly borrador = inject(Borrador);
  private readonly bloqueo = inject(BloqueoEdicion);
  private readonly aviso = inject(MatSnackBar);
  private readonly ventanas = inject(MatDialog);

  private readonly barra = viewChild<ElementRef<HTMLElement>>('barra');

  constructor() {
    /*
     * Publica en `--alto-barra-edicion` (en <html>) lo que mide la barra
     * mientras se ve, para que el pie de página le deje justo ese sitio con
     * su propio fondo: antes la app reservaba 76 px fijos, que en pantalla
     * ancha dejaban una franja blanca bajo el pie y en el móvil, donde la
     * barra ocupa varias líneas, no bastaban. Sin barra, la variable se quita.
     */
    effect((alLimpiar) => {
      const barra = this.barra()?.nativeElement;
      const raiz = document.documentElement.style;
      if (!barra) return;
      const publicar = () => raiz.setProperty('--alto-barra-edicion', `${barra.offsetHeight}px`);
      const observador = new ResizeObserver(publicar);
      observador.observe(barra);
      publicar();
      alLimpiar(() => {
        observador.disconnect();
        raiz.removeProperty('--alto-barra-edicion');
      });
    });
  }

  protected async guardar(): Promise<void> {
    // Lo irreversible (eliminar ediciones) se confirma antes de enviar nada:
    // si se cancela, todo sigue pendiente, también lo que no se iba a borrar.
    for (const aviso of this.borrador.avisosAntesDeGuardar()) {
      const ventana = this.ventanas.open<DialogoConfirmacion, DatosConfirmacion, boolean>(
        DialogoConfirmacion,
        { data: aviso, width: 'min(560px, 94vw)' },
      );
      if (!(await firstValueFrom(ventana.afterClosed()))) return;
    }

    const todoGuardado = await this.borrador.guardar();
    if (!todoGuardado && this.auth.sesionCaducada()) return;
    this.aviso.open(
      todoGuardado ? 'Cambios guardados' : this.borrador.aviso(),
      'Cerrar',
      // Un fallo se lee con calma: dice qué no se guardó y por qué.
      { duration: todoGuardado ? 2500 : 9000 },
    );
  }

  protected descartar(): void {
    this.borrador.descartar();
    this.aviso.open('Cambios descartados', 'Cerrar', { duration: 2500 });
  }

  /**
   * Ya no descarta lo pendiente por su cuenta: con cambios sin guardar o
   * campos por completar no se sale, y el aviso dice qué hacer antes.
   */
  protected salir(): void {
    this.bloqueo.salirDelModoEdicion();
  }
}
