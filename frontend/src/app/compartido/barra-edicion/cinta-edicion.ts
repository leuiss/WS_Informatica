import { Component, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { Autenticacion } from '../../core/servicios/autenticacion';

/**
 * Cinta amarilla de arriba, con el modo edición activo: avisa de que se está
 * editando. La pareja de la barra de abajo (`BarraEdicion`, en esta misma
 * carpeta), que es la que guarda o descarta. Va dentro del encabezado, y no
 * suelta en la página: así queda fija con él al desplazarse, y el encabezado
 * cuenta su alto al compensar lo que crece al aparecer
 * (`compensarCambiosDeAlto`).
 */
@Component({
  selector: 'app-cinta-edicion',
  imports: [MatIconModule],
  templateUrl: './cinta-edicion.html',
  styleUrl: './cinta-edicion.scss',
})
export class CintaEdicion {
  protected readonly auth = inject(Autenticacion);
}
