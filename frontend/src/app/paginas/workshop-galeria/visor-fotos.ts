import { Component, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { FotoArchivo } from '../../compartido/archivo-protegido/archivo-protegido';

export interface FotoVisor {
  clave: string;
  id: number | null;
  url: string | null;
}

export interface DatosVisor {
  fotos: FotoVisor[];
  inicio: number;
  protegida: boolean;
  alt: string;
}

const DESLIZAMIENTO_MINIMO = 50;

@Component({
  selector: 'app-visor-fotos',
  imports: [MatDialogModule, MatButtonModule, MatIconModule, FotoArchivo],
  templateUrl: './visor-fotos.html',
  styleUrl: './visor-fotos.scss',
})
export class VisorFotos {
  protected readonly datos = inject<DatosVisor>(MAT_DIALOG_DATA);
  private readonly ventana = inject<MatDialogRef<VisorFotos>>(MatDialogRef);

  protected readonly actual = signal(this.datos.inicio);
  protected readonly animar = signal(false);
  protected readonly hayAnterior = computed(() => this.actual() > 0);
  protected readonly haySiguiente = computed(() => this.actual() < this.datos.fotos.length - 1);

  private inicioToque: number | null = null;

  constructor() {
    this.ventana
      .keydownEvents()
      .pipe(takeUntilDestroyed())
      .subscribe((evento) => {
        if (evento.key === 'ArrowLeft') this.anterior();
        else if (evento.key === 'ArrowRight') this.siguiente();
      });
  }

  protected anterior(): void {
    if (!this.hayAnterior()) return;
    this.animar.set(true);
    this.actual.update((indice) => indice - 1);
  }

  protected siguiente(): void {
    if (!this.haySiguiente()) return;
    this.animar.set(true);
    this.actual.update((indice) => indice + 1);
  }

  protected cerca(indice: number): boolean {
    return Math.abs(indice - this.actual()) <= 1;
  }

  protected alHacerClic(evento: MouseEvent): void {
    if (!(evento.target as HTMLElement).closest('img, button')) this.ventana.close();
  }

  protected alTocar(evento: PointerEvent): void {
    this.inicioToque = evento.pointerType === 'mouse' ? null : evento.clientX;
  }

  protected alSoltar(evento: PointerEvent): void {
    if (this.inicioToque === null) return;
    const recorrido = evento.clientX - this.inicioToque;
    this.inicioToque = null;
    if (recorrido > DESLIZAMIENTO_MINIMO) this.anterior();
    else if (recorrido < -DESLIZAMIENTO_MINIMO) this.siguiente();
  }

  protected alCancelar(): void {
    this.inicioToque = null;
  }
}
