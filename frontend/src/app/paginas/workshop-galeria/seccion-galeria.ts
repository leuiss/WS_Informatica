import { Component, ElementRef, computed, effect, input, output, signal, viewChild } from '@angular/core';
import { CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { FotoArchivo } from '../../compartido/archivo-protegido/archivo-protegido';
import { Archivo, BloqueGaleria, NOMBRES_BLOQUE_GALERIA, otroBloque } from '../../core/modelos';
import { FotoPorSubir } from '../../core/servicios/galeria';

/** En modo edición, la rejilla nace de 3×2 y, al bajar, crece de fila en fila. */
const POR_FILA = 3;
const FILAS_INICIALES = 2;

/**
 * Fuera del modo edición, el mosaico: una foto grande y cuatro pequeñas. Si
 * hay más, la última pequeña dice cuántas quedan y abre el visor.
 */
const EN_MOSAICO = 5;

/** Una casilla de la rejilla: una foto guardada, o una elegida y aún sin subir. */
export interface Casilla {
  clave: string;
  guardada: Archivo | null;
  nueva: FotoPorSubir | null;
  /** Guardada y marcada para borrar al guardar. */
  marcada: boolean;
  /** Guardada en el otro bloque y pasada a este, sin guardar. */
  movida: boolean;
}

/**
 * Un bloque de la galería de una edición —el evento principal o los
 * talleres—: su título con el número de fotos y, debajo, un mosaico de cinco:
 * la primera en grande a la izquierda y cuatro pequeñas a la derecha, en dos
 * filas de dos. Con más de cinco, la quinta se oscurece con «+N fotos más» y
 * abre el visor desde ella. Con menos, el mosaico se adapta (`mosaico--N`).
 * Sin fotos, dice «Sin fotos».
 *
 * En modo edición, en cambio, la rejilla de siempre con todas las fotos, que
 * crece al bajar: para ordenarlas, pasarlas al otro bloque o borrarlas hay que
 * verlas todas. Ahí está también «Subir Fotos».
 *
 * Solo pinta y avisa: qué queda pendiente lo decide la página (`Galeria`).
 */
@Component({
  selector: 'app-seccion-galeria',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, FotoArchivo, CdkDropList, CdkDrag, CdkDragHandle],
  templateUrl: './seccion-galeria.html',
  styleUrl: './seccion-galeria.scss',
})
export class SeccionGaleria {
  readonly bloque = input.required<BloqueGaleria>();
  readonly casillas = input.required<Casilla[]>();
  /** Cuántas habrá al guardar: sin las marcadas y con las que están por subir. */
  readonly total = input.required<number>();
  readonly editando = input(false);
  readonly guardando = input(false);
  readonly cargando = input(false);
  /** De una edición privada: las fotos se piden con la sesión. */
  readonly protegida = input(false);
  readonly alt = input('');

  readonly subir = output<File[]>();
  readonly abrir = output<Casilla>();
  readonly alternar = output<Casilla>();
  readonly mover = output<Casilla>();
  readonly reordenar = output<CdkDragDrop<Casilla[]>>();

  protected readonly nombre = computed(() => NOMBRES_BLOQUE_GALERIA[this.bloque()]);
  protected readonly nombreDelOtro = computed(() => NOMBRES_BLOQUE_GALERIA[otroBloque(this.bloque())]);

  /** Cuántas fotos se enseñan; crece al llegar al final del bloque. */
  private readonly visibles = signal(POR_FILA * FILAS_INICIALES);
  protected readonly mostradas = computed(() => this.casillas().slice(0, this.visibles()));
  protected readonly quedanMas = computed(() => this.casillas().length > this.visibles());

  /** Las del mosaico, y cuántas quedan fuera de él (las que anuncia «+N fotos más»). */
  protected readonly mosaico = computed(() => this.casillas().slice(0, EN_MOSAICO));
  protected readonly fuera = computed(() => Math.max(0, this.casillas().length - EN_MOSAICO));

  /** Marca al final de la rejilla: al entrar en pantalla se añade otra fila. */
  private readonly centinela = viewChild<ElementRef<HTMLElement>>('centinela');

  constructor() {
    // Desplazamiento infinito. En vez de escuchar el scroll, se observa una
    // marca al final de la rejilla: Angular la quita del DOM cuando ya no
    // quedan fotos por enseñar, y la limpieza deja de observarla. Leer
    // `visibles` rehace el observador con cada fila añadida: un
    // `IntersectionObserver` solo avisa de los *cambios*, y si la marca no
    // llega a salir de la pantalla la rejilla se quedaría corta.
    effect((alLimpiar) => {
      const elemento = this.centinela()?.nativeElement;
      this.visibles();
      if (!elemento) return;
      const observador = new IntersectionObserver((entradas) => {
        if (entradas.some((entrada) => entrada.isIntersecting)) {
          this.visibles.update((cuantas) => cuantas + POR_FILA);
        }
      });
      observador.observe(elemento);
      alLimpiar(() => observador.disconnect());
    });
  }

  protected alElegir(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    const fotos = Array.from(entrada.files ?? []);
    // Se limpia: si no, elegir el mismo archivo otra vez no dispararía el evento.
    entrada.value = '';
    if (fotos.length) this.subir.emit(fotos);
  }

  protected ayudaPapelera(casilla: Casilla): string {
    if (casilla.nueva) return 'No subir esta foto';
    return casilla.marcada ? 'Se eliminará al guardar — clic para conservarla' : 'Eliminar esta foto';
  }

  protected ayudaMover(casilla: Casilla): string {
    return casilla.movida
      ? `Devolver a «${this.nombreDelOtro()}»`
      : `Pasar a «${this.nombreDelOtro()}» (se aplica al guardar)`;
  }
}
