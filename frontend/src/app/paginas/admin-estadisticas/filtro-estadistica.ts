import { Component, input, model } from '@angular/core';

export interface OpcionFiltro {
  valor: string;
  etiqueta: string;
}

@Component({
  selector: 'app-filtro-estadistica',
  templateUrl: './filtro-estadistica.html',
  styleUrl: './filtro-estadistica.scss',
})
export class FiltroEstadistica {
  readonly etiqueta = input.required<string>();
  readonly opciones = input.required<readonly OpcionFiltro[]>();
  readonly valor = model.required<string>();
}
