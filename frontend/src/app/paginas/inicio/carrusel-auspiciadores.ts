import {
  Component, ElementRef, afterRenderEffect, inject, input, signal, untracked, viewChild, viewChildren,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Auspiciadores, LogoAuspiciador } from '../../core/servicios/auspiciadores';
import { Borrador } from '../../core/servicios/borrador';
import { LIMITES_SUBIDA, MAXIMO_AUSPICIADORES, textoDePeso } from '../../core/modelos';

/** Lo que avanza el carrusel, de derecha a izquierda, en píxeles por segundo. */
const VELOCIDAD = 40;

/**
 * El carrusel de «Auspiciadores destacados», en el inicio: los logos pasan
 * solos de derecha a izquierda, sin fin, al ancho de los bloques de arriba.
 *
 * Sin fin porque la pista lleva la lista repetida: dos mitades iguales, y la
 * animación la corre justo media pista, así que al volver a empezar se ve lo
 * mismo. Cada mitad lleva tantas copias como hagan falta para cubrir el ancho,
 * y la duración sale de lo que mide: así avanza a `VELOCIDAD` con cualquier
 * número de logos. Se vuelve a medir cuando cambia el ancho o termina de
 * cargar un logo.
 *
 * En el modo edición se queda quieto, en una rejilla: cada logo con su
 * papelera y, al final, «Agregar logo» (como las fotos de la galería).
 */
@Component({
  selector: 'app-carrusel-auspiciadores',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './carrusel-auspiciadores.html',
  styleUrl: './carrusel-auspiciadores.scss',
})
export class CarruselAuspiciadores {
  protected readonly auspiciadores = inject(Auspiciadores);
  protected readonly borrador = inject(Borrador);
  private readonly aviso = inject(MatSnackBar);

  readonly editando = input(false);

  /** Copias de la lista en la pista, numeradas: siempre par, una mitad y su repetición. */
  protected readonly copias = signal([0, 1]);
  /** Segundos que tarda en correr media pista; 0 mientras no se ha medido. */
  protected readonly duracion = signal(0);

  protected readonly limiteLogo = textoDePeso(LIMITES_SUBIDA.logo);
  protected readonly maximo = MAXIMO_AUSPICIADORES;

  private readonly ventana = viewChild<ElementRef<HTMLElement>>('ventana');
  private readonly grupos = viewChildren<ElementRef<HTMLElement>>('grupo');

  constructor() {
    afterRenderEffect((alLimpiar) => {
      const ventana = this.ventana()?.nativeElement;
      const grupo = this.grupos()[0]?.nativeElement;
      if (!ventana || !grupo) return;

      // Sin seguir lo que lee: medir cambia las copias, y el efecto ya se repite
      // cuando cambian los grupos de la pista.
      const medir = () => untracked(() => this.medir(ventana, grupo));
      medir();
      const observador = new ResizeObserver(medir);
      observador.observe(ventana);
      observador.observe(grupo);
      // También al cargar cada logo, que es cuando el grupo toma su ancho: el
      // observador no avisa mientras la pestaña no se pinta. `load` no sube
      // por el árbol: se escucha en la fase de captura.
      ventana.addEventListener('load', medir, true);
      alLimpiar(() => {
        observador.disconnect();
        ventana.removeEventListener('load', medir, true);
      });
    });
  }

  /**
   * Cuántas copias caben en media pista para cubrir el ancho visible, y cuánto
   * tarda en pasar esa media pista a `VELOCIDAD`. Con el ancho de la caja (sin
   * el desplazamiento de la animación) y sin redondear: una fracción de píxel
   * por vuelta se notaría como un salto.
   */
  private medir(ventana: HTMLElement, grupo: HTMLElement): void {
    const anchoGrupo = grupo.getBoundingClientRect().width;
    const anchoVentana = ventana.clientWidth;
    if (!anchoGrupo || !anchoVentana) return;

    const porMitad = Math.max(1, Math.ceil(anchoVentana / anchoGrupo));
    if (this.copias().length !== 2 * porMitad) {
      this.copias.set(Array.from({ length: 2 * porMitad }, (_, numero) => numero));
    }
    this.duracion.set((porMitad * anchoGrupo) / VELOCIDAD);
  }

  protected alElegir(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    const archivos = [...(entrada.files ?? [])];
    // Se limpia: si no, elegir el mismo archivo otra vez no dispararía el evento.
    entrada.value = '';
    const mensaje = this.auspiciadores.agregar(archivos);
    if (mensaje) this.aviso.open(mensaje, 'Cerrar', { duration: 6000 });
  }

  protected ayudaPapelera(logo: LogoAuspiciador): string {
    if (logo.origen === 'nuevo') return 'Quitar (aún no se ha subido)';
    return logo.marcado ? 'Se quitará al guardar — clic para conservarlo' : 'Quitar del carrusel';
  }
}
