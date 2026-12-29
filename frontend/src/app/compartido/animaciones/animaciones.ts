import { DestroyRef, Directive, ElementRef, NgZone, afterNextRender, effect, inject, input } from '@angular/core';

const SIN_MOVIMIENTO = '(prefers-reduced-motion: reduce)';
const PARTE_VISIBLE = 0.30;
const UMBRALES = [0, 0.05, 0.1, 0.15, 0.2, PARTE_VISIBLE];

function seVeLoSuficiente(entrada: IntersectionObserverEntry): boolean {
  if (!entrada.isIntersecting) return false;
  const pantalla = entrada.rootBounds?.height ?? window.innerHeight;
  return entrada.intersectionRatio >= PARTE_VISIBLE || entrada.intersectionRect.height >= pantalla - 1;
}
const CIFRA = /^(\D*)(\d+)(.*)$/s;

function alAparecer(elemento: Element, accion: () => void): () => void {
  const zona = inject(NgZone);
  let observador: IntersectionObserver | null = null;
  let vigente = true;
  const dejarDeObservar = () => {
    vigente = false;
    observador?.disconnect();
  };

  afterNextRender(() => {
    if (!vigente) return;
    observador = zona.runOutsideAngular(
      () =>
        new IntersectionObserver(
          (entradas) => {
            if (!entradas.some(seVeLoSuficiente)) return;
            dejarDeObservar();
            accion();
          },
          { threshold: UMBRALES },
        ),
    );
    observador.observe(elemento);
  });
  inject(DestroyRef).onDestroy(dejarDeObservar);
  return dejarDeObservar;
}

function contarHasta(texto: string, avance: number): string {
  const partes = CIFRA.exec(texto);
  if (!partes) return texto;
  const [, antes, cifra, despues] = partes;
  return `${antes}${Math.floor(Number(cifra) * avance)}${despues}`;
}

export type OrigenAparicion = 'abajo' | 'izquierda' | 'derecha';

@Directive({
  selector: '[appAparecer]',
  host: { class: 'aparecer', '[attr.data-aparecer]': 'origen()' },
})
export class Aparecer {
  readonly origen = input.required<OrigenAparicion>({ alias: 'appAparecer' });

  constructor() {
    const elemento = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    alAparecer(elemento, () => elemento.classList.add('aparecer--visible'));
  }
}

@Directive({ selector: '[appConteo]' })
export class Conteo {
  readonly texto = input.required<string>({ alias: 'appConteo' });
  readonly duracion = input.required<number>();
  readonly quieto = input(false);

  private readonly elemento = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly dejarDeObservar = alAparecer(this.elemento, () => this.contar());
  private terminado = false;
  private cuadro = 0;

  constructor() {
    if (window.matchMedia(SIN_MOVIMIENTO).matches) this.terminar();
    inject(DestroyRef).onDestroy(() => cancelAnimationFrame(this.cuadro));

    effect(() => {
      const texto = this.texto();
      if (this.quieto()) this.terminar();
      if (this.terminado) this.escribir(texto);
      else if (!this.cuadro) this.escribir(contarHasta(texto, 0));
    });
  }

  private contar(): void {
    if (this.terminado) return;
    const inicio = performance.now();
    const paso = (ahora: number) => {
      const avance = Math.min(Math.max(ahora - inicio, 0) / this.duracion(), 1);
      if (avance === 1) {
        this.terminar();
        this.escribir(this.texto());
        return;
      }
      this.escribir(contarHasta(this.texto(), 1 - (1 - avance) ** 2));
      this.cuadro = requestAnimationFrame(paso);
    };
    this.cuadro = requestAnimationFrame(paso);
  }

  private terminar(): void {
    this.terminado = true;
    this.dejarDeObservar();
    cancelAnimationFrame(this.cuadro);
  }

  private escribir(texto: string): void {
    if (this.elemento.textContent !== texto) this.elemento.textContent = texto;
  }
}
