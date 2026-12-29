import { Component, computed, input, signal } from '@angular/core';

export interface FilaBarra {
  clave: string | number;
  etiqueta: string;
  detalle?: string;
  valor: number;
}

export interface Unidad {
  una: string;
  varias: string;
}

const NUMERO = new Intl.NumberFormat('es-CL');

export function enCifras(valor: number): string {
  return NUMERO.format(valor);
}

@Component({
  selector: 'app-barras-estadistica',
  templateUrl: './barras-estadistica.html',
  styleUrl: './barras-estadistica.scss',
})
export class BarrasEstadistica {
  readonly filas = input.required<FilaBarra[]>();
  readonly unidad = input.required<Unidad>();
  readonly limite = input<number | null>(null);
  readonly vacio = input('Sin registros con estos filtros');

  protected readonly todas = signal(false);
  protected readonly enCifras = enCifras;

  protected readonly maximo = computed(() => Math.max(1, ...this.filas().map((fila) => fila.valor)));
  protected readonly sinDatos = computed(() => this.filas().every((fila) => fila.valor === 0));

  protected readonly visibles = computed(() => {
    const limite = this.limite();
    return limite && !this.todas() ? this.filas().slice(0, limite) : this.filas();
  });

  protected texto(valor: number): string {
    const { una, varias } = this.unidad();
    return `${enCifras(valor)} ${valor === 1 ? una : varias}`;
  }

  protected ancho(valor: number): number {
    return (valor / this.maximo()) * 100;
  }
}
