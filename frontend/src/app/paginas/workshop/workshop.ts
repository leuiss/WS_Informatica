import {
  Component, ElementRef, afterRenderEffect, computed, effect, inject, input, signal, untracked, viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  CdkDrag, CdkDragDrop, CdkDragHandle, CdkDropList, moveItemInArray,
} from '@angular/cdk/drag-drop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Autenticacion } from '../../core/servicios/autenticacion';
import { TipoActividad, Workshops } from '../../core/servicios/workshops';
import { Medios } from '../../core/servicios/medios';
import { MarcoMedio } from '../../compartido/marco-medio/marco-medio';
import { CampoEditable } from '../../compartido/campo-editable/campo-editable';
import { TarjetaTaller } from '../../compartido/tarjeta-taller/tarjeta-taller';
import { CabeceraWorkshop } from './cabecera-workshop';
import { FechaEventoPipe } from '../../compartido/fecha-evento.pipe';
import {
  COLORES_EVENTO, EventoCronograma, Exposicion, MAXIMOS_EVENTO, MAXIMOS_EXPOSICION, MINIMOS_EVENTO,
  MINIMOS_EXPOSICION, Taller,
} from '../../core/modelos';

@Component({
  selector: 'app-workshop',
  imports: [
    RouterLink, MatButtonModule, MatIconModule, MatSelectModule, MatTooltipModule,
    CdkDropList, CdkDrag, CdkDragHandle,
    MarcoMedio, CampoEditable, TarjetaTaller, CabeceraWorkshop, FechaEventoPipe,
  ],
  templateUrl: './workshop.html',
  styleUrl: './workshop.scss',
})
export class Workshop {
  readonly slug = input<string>('');

  protected readonly auth = inject(Autenticacion);
  private readonly servicio = inject(Workshops);
  private readonly medios = inject(Medios);

  protected readonly edicionesListas = this.servicio.edicionesListas;

  /**
   * Caracteres que exige cada campo obligatorio de las tarjetas. Son los mismos
   * que cuenta el servicio para no dejar guardar, así que lo resaltado y lo que
   * bloquea coinciden. Los del taller los aplica su propia tarjeta.
   */
  protected readonly minimos = {
    exposicion: MINIMOS_EXPOSICION,
    evento: MINIMOS_EVENTO,
  };
  protected readonly maximos = {
    exposicion: MAXIMOS_EXPOSICION,
    evento: MAXIMOS_EVENTO,
  };
  /** Los selectores circulares bajo la hora de cada evento, en edición. */
  protected readonly coloresEvento = COLORES_EVENTO;

  /**
   * La edición del slug de la ruta. Ya no se cae a otra si no existe: con
   * datos reales, enseñar una edición distinta a la de la dirección confunde.
   */
  protected readonly edicion = computed(() => this.servicio.obtenerPorSlug(this.slug()));

  /** Cada exposición es también la tarjeta de su expositor confirmado. */
  protected readonly exposiciones = computed(() => this.deLaEdicion((id) => this.servicio.exposicionesDe(id)));
  protected readonly talleres = computed(() => this.deLaEdicion((id) => this.servicio.talleresDe(id)));
  protected readonly cronograma = computed(() => this.deLaEdicion((id) => this.servicio.cronogramaDe(id)));

  constructor() {
    // En cuanto se sabe qué edición es, se piden sus exposiciones, talleres y
    // cronograma. El servicio no repite la petición si ya la hizo.
    effect(() => {
      const id = this.edicion()?.id;
      if (id) untracked(() => void this.servicio.asegurarContenido(id));
    });

    // Los selectores de asignación necesitan las cuentas, y solo tiene sentido
    // pedirlas a quien puede editar esta página.
    effect(() => {
      if (this.editando()) untracked(() => this.servicio.cargarPersonas());
    });

    // Las flechas y el difuminado del carrusel se recalculan al pintarlo,
    // cuando cambian sus tarjetas (llegan de la API, se agregan o se quitan,
    // o se entra al modo edición) y cuando cambia su ancho; al desplazarlo,
    // los recalcula su evento `scroll`.
    afterRenderEffect((alLimpiar) => {
      const carrusel = this.carrusel()?.nativeElement;
      this.exposiciones();
      this.editando();
      if (!carrusel) return;
      this.actualizarFlechas();
      const observador = new ResizeObserver(() => this.actualizarFlechas());
      observador.observe(carrusel);
      alLimpiar(() => observador.disconnect());
    });
  }

  private deLaEdicion<T>(leer: (id: number) => T[]): T[] {
    const id = this.edicion()?.id;
    return id ? leer(id) : [];
  }

  /**
   * Los controles de esta página exigen «Modificar el contenido de un
   * workshop» (`instancia.modificar`) **sobre esta edición**:
   * un tallerista entra en modo edición para su taller, pero no puede tocar
   * expositores, talleres ni cronograma de aquí; y un organizador solo edita
   * la edición a la que está vinculado.
   */
  protected readonly editando = computed(
    () =>
      this.auth.editando() &&
      this.auth.puedeEn('instancia.modificar', this.edicion()?.id),
  );

  // La cabecera (portada, título, datos y botones, «Inscribirse» incluido) la lleva su propio
  // componente, `CabeceraWorkshop`.

  // ─── Asignación a una cuenta (opcional) ───────────────────────────────

  /**
   * Cuentas a las que se puede asignar una actividad: solo las vinculadas a
   * esta edición. La asignación no crea nada: solo permite que esa persona
   * afine su ficha y suba sus archivos, así que una misma cuenta puede
   * aparecer en varias.
   */
  protected readonly expositores = computed(() =>
    this.servicio.personasConRol('expositor', this.edicion()?.id),
  );
  protected readonly talleristas = computed(() =>
    this.servicio.personasConRol('tallerista', this.edicion()?.id),
  );

  /**
   * «Asignar un expositor a una exposición» y «Asignar un tallerista a un
   * taller» son filas propias de la Tabla RBAC v13. Hoy coinciden con la del
   * contenido, pero pueden dejar de hacerlo.
   */
  protected readonly puedeAsignarExpositor = computed(
    () => this.editando() && this.auth.puedeEn('expositor.asignar', this.edicion()?.id),
  );
  protected readonly puedeAsignarTallerista = computed(
    () => this.editando() && this.auth.puedeEn('tallerista.asignar', this.edicion()?.id),
  );

  protected asignar(tipo: TipoActividad, id: number, persona: number | null): void {
    this.servicio.asignar(tipo, id, persona);
  }

  // ─── Expositores confirmados / exposiciones ───────────────────────────

  /**
   * La tarjeta nace vacía y con el nombre escrito a mano: no hace falta que
   * la persona tenga cuenta para anunciar su exposición.
   */
  protected agregarExposicion(): void {
    const edicion = this.edicion();
    if (edicion) this.servicio.agregarExposicion(edicion.id);
  }

  protected actualizarExposicion(
    exposicion: Exposicion,
    campo: keyof Exposicion,
    valor: string,
  ): void {
    this.servicio.actualizarExposicion(exposicion.id, { [campo]: valor });
  }

  protected quitarExposicion(exposicion: Exposicion): void {
    this.servicio.quitarExposicion(exposicion.id);
  }

  // ─── Carrusel de expositores ──────────────────────────────────────────

  private readonly carrusel = viewChild<ElementRef<HTMLElement>>('carrusel');
  /** Si quedan tarjetas fuera de la vista a la izquierda / a la derecha: cada una enseña su flecha. */
  protected readonly hayAntes = signal(false);
  protected readonly hayDespues = signal(false);
  /**
   * Si el borde izquierdo / derecho corta una tarjeta: ese lado se difumina.
   * No es lo mismo que la flecha: al empezar a desplazarse, la primera
   * tarjeta sigue entera en el relleno del carrusel, y una tarjeta puede
   * acabar justo en el borde con más detrás.
   */
  protected readonly corteAntes = signal(false);
  protected readonly corteDespues = signal(false);

  /** Las flechas y el difuminado de los bordes, que dicen si hay más hacia cada lado. */
  protected actualizarFlechas(): void {
    const carrusel = this.carrusel()?.nativeElement;
    if (!carrusel) return;
    // Un píxel de margen: con zoom, el desplazamiento llega con decimales y al
    // final del todo puede quedar a 0,5 del máximo.
    const restante = carrusel.scrollWidth - carrusel.clientWidth - carrusel.scrollLeft;
    this.hayAntes.set(carrusel.scrollLeft > 1);
    this.hayDespues.set(restante > 1);

    // Medidas en pantalla, con el mismo píxel de margen: una tarjeta está
    // cortada si el borde la atraviesa, no si solo la roza.
    const caja = carrusel.getBoundingClientRect();
    const tarjetas = [...carrusel.children].map((tarjeta) => tarjeta.getBoundingClientRect());
    const corta = (borde: number) => tarjetas.some((t) => t.left < borde - 1 && t.right > borde + 1);
    this.corteAntes.set(corta(caja.left));
    this.corteDespues.set(corta(caja.right));
  }

  /**
   * Avanza (1) o retrocede (-1) tantas tarjetas como se ven enteras, al menos
   * una, para que la siguiente tanda empiece donde empezaba esta. El paso es
   * el de una tarjeta más el hueco entre dos, medidos, no copiados del scss.
   */
  protected desplazarCarrusel(sentido: 1 | -1): void {
    const carrusel = this.carrusel()?.nativeElement;
    const tarjeta = carrusel?.firstElementChild as HTMLElement | null;
    if (!carrusel || !tarjeta) return;
    const paso = tarjeta.offsetWidth + parseFloat(getComputedStyle(carrusel).columnGap || '0');
    const tarjetas = Math.max(1, Math.floor(carrusel.clientWidth / paso));
    const sinMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    carrusel.scrollBy({ left: sentido * tarjetas * paso, behavior: sinMovimiento ? 'auto' : 'smooth' });
  }

  /**
   * Fotos de la tarjeta fuera de edición: una, o dos si la exposición la dan
   * dos personas. Es solo visual, como en los talleres: el encargado sigue
   * siendo una cuenta.
   */
  protected fotosDeExposicion(exposicion: Exposicion): string[] {
    const base = `exposicion.${exposicion.id}`;
    return this.medios.fotosVisibles([`${base}.foto`, `${base}.foto2`]);
  }

  // ─── Talleres ─────────────────────────────────────────────────────────

  protected agregarTaller(): void {
    const edicion = this.edicion();
    if (edicion) this.servicio.agregarTaller(edicion.id);
  }

  // Los campos del taller los edita su tarjeta; aquí queda lo que es de la
  // edición: quitarlo y asignarlo.

  protected quitarTaller(taller: Taller): void {
    this.servicio.quitarTaller(taller.id);
  }

  protected asignarTaller(taller: Taller, cuenta: number | null): void {
    this.servicio.asignar('talleres', taller.id, cuenta);
  }

  // ─── Cronograma ───────────────────────────────────────────────────────

  protected agregarEvento(): void {
    const edicion = this.edicion();
    if (edicion) this.servicio.agregarEvento(edicion.id);
  }

  protected actualizarEvento(
    evento: EventoCronograma,
    campo: keyof EventoCronograma,
    valor: string,
  ): void {
    this.servicio.actualizarEvento(evento.id, { [campo]: valor });
  }

  protected quitarEvento(evento: EventoCronograma): void {
    this.servicio.quitarEvento(evento.id);
  }

  /** Suelta un evento arrastrado en otra posición del programa. */
  protected reordenarEvento(arrastre: CdkDragDrop<EventoCronograma[]>): void {
    const edicion = this.edicion();
    if (!edicion || arrastre.previousIndex === arrastre.currentIndex) return;

    const ids = this.cronograma().map((evento) => evento.id);
    moveItemInArray(ids, arrastre.previousIndex, arrastre.currentIndex);
    this.servicio.reordenarEventos(edicion.id, ids);
  }
}
