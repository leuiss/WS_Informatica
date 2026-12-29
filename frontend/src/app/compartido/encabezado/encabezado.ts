import {
  Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, signal, viewChild,
} from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenu, MatMenuModule } from '@angular/material/menu';
import { Autenticacion } from '../../core/servicios/autenticacion';
import { BloqueoEdicion } from '../../core/servicios/bloqueo-edicion';
import { Workshops } from '../../core/servicios/workshops';
import { CintaEdicion } from '../barra-edicion/cinta-edicion';
import { FechaEventoPipe } from '../fecha-evento.pipe';

/** Dónde va la flecha del menú de usuario, en fracción de su ancho: la del diseño. */
const FLECHA_MENU = 0.59;
/** Lo que el menú deja libre, como mínimo, a cada lado de la pantalla. */
const MARGEN_MENU = 8;

/**
 * Barra fija con el menú, la sesión y el modo edición. Los logos, que antes
 * iban a sus lados, están en `app-panel-logos`, sobre la portada de inicio.
 */
@Component({
  selector: 'app-encabezado',
  imports: [RouterLink, RouterLinkActive, MatButtonModule, MatIconModule, MatMenuModule, CintaEdicion, FechaEventoPipe],
  templateUrl: './encabezado.html',
  styleUrl: './encabezado.scss',
  host: { '(window:scroll)': 'alDesplazar()' },
})
export class Encabezado {
  protected readonly auth = inject(Autenticacion);
  /** Desactivar el modo edición o cerrar sesión pasan por aquí: lo pendiente lo impide. */
  protected readonly bloqueo = inject(BloqueoEdicion);
  protected readonly workshops = inject(Workshops);
  private readonly injector = inject(Injector);
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destruir = inject(DestroyRef);

  /** Si el menú de navegación del celular está abierto: la hamburguesa pasa a ser una «X». */
  protected readonly menuMovilAbierto = signal(false);

  /** Si la página se ha desplazado: entonces la barra toma el velo translúcido. */
  protected readonly desplazado = signal(false);

  /** Las del círculo del menú de usuario: la primera letra de la primera palabra y la de la última. */
  protected readonly iniciales = computed(() => {
    const palabras = this.auth.usuario()?.nombreApellido.trim().split(/\s+/) ?? [];
    if (!palabras.length) return '';
    const ultima = palabras.length > 1 ? palabras[palabras.length - 1] : '';
    return (palabras[0].charAt(0) + ultima.charAt(0)).toUpperCase();
  });

  private readonly menuUsuario = viewChild.required<MatMenu>('menuUsuario');
  private readonly avatar = viewChild.required('avatar', { read: ElementRef });
  private readonly menuNavegacion = viewChild.required<MatMenu>('menuNavegacion');
  private readonly hamburguesa = viewChild.required<ElementRef<HTMLElement>>('hamburguesa');

  constructor() {
    afterNextRender(() => {
      // La página puede abrirse ya desplazada (al recargar, el navegador
      // recupera la posición) sin que llegue ningún evento de desplazamiento.
      this.alDesplazar();
      this.compensarCambiosDeAlto();
    });
  }

  /**
   * La barra es fija, pero ocupa su sitio arriba de la página: cuando crece o
   * encoge —la cinta amarilla al activar o desactivar el modo edición— empujaba
   * todo lo de abajo, y con la página
   * desplazada el contenido bajaba o subía solo. Entonces la página se
   * desplaza lo mismo que cambió la barra, y lo que se ve se queda donde
   * estaba. Arriba del todo no hay nada que compensar: ahí el contenido baja,
   * como debe, para dejar ver la cinta. El observador avisa antes de pintar,
   * así que no se ve ningún salto.
   */
  private compensarCambiosDeAlto(): void {
    const barra = this.anfitrion.nativeElement;
    let alto = barra.offsetHeight;
    const observador = new ResizeObserver(() => {
      const diferencia = barra.offsetHeight - alto;
      alto = barra.offsetHeight;
      if (diferencia !== 0 && window.scrollY > 0) window.scrollBy(0, diferencia);
    });
    observador.observe(barra);
    this.destruir.onDestroy(() => observador.disconnect());
  }

  /**
   * Llega con cada evento de desplazamiento, pero la señal solo cambia —y la
   * clase de la barra solo se toca— al salir de la parte de arriba o volver a ella.
   */
  protected alDesplazar(): void {
    this.desplazado.set(window.scrollY > 0);
  }

  /**
   * Material alinea el menú con un borde del botón que lo abre; el diseño lo
   * quiere más centrado, con la flecha a `FLECHA_MENU` de su ancho y apuntando
   * al botón, sin salirse de la pantalla. Lo corre con `left` (el panel es
   * relativo) y le pasa a la flecha su sitio en `--flecha-x`. Se mide con
   * `offset*` y la caja de su `offsetParent`, sin transformaciones: el panel
   * entra escalado. Espera al siguiente renderizado, en el que Material lo coloca.
   * Sirve para los dos: el de usuario (la persona) y el de navegación del
   * celular (la hamburguesa), que pegado al borde izquierdo queda a 8 px de él.
   */
  protected colocarMenu(cual: 'usuario' | 'navegacion'): void {
    afterNextRender(() => {
      const menu = cual === 'usuario' ? this.menuUsuario() : this.menuNavegacion();
      const disparador = cual === 'usuario' ? this.avatar().nativeElement : this.hamburguesa().nativeElement;
      const panel = document.getElementById(menu.panelId);
      panel?.style.setProperty('left', '0px');
      const referencia = panel?.offsetParent;
      if (!panel || !referencia) return;

      const boton = (disparador as HTMLElement).getBoundingClientRect();
      const centro = boton.left + boton.width / 2;
      const ancho = panel.offsetWidth;
      const actual = referencia.getBoundingClientRect().left + panel.offsetLeft;
      const deseada = Math.max(
        MARGEN_MENU,
        Math.min(centro - ancho * FLECHA_MENU, window.innerWidth - MARGEN_MENU - ancho),
      );
      panel.style.left = `${deseada - actual}px`;
      panel.style.setProperty('--flecha-x', `${centro - deseada}px`);
    }, { injector: this.injector });
  }

}
