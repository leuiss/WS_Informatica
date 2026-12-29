import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Encabezado } from './compartido/encabezado/encabezado';
import { PiePagina } from './compartido/pie-pagina/pie-pagina';
import { BarraEdicion } from './compartido/barra-edicion/barra-edicion';
import { BloqueoEdicion } from './core/servicios/bloqueo-edicion';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Encabezado, PiePagina, BarraEdicion],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  constructor() {
    // Desde el arranque: vigila la recarga de la página con el modo edición activo.
    inject(BloqueoEdicion);
  }
}
