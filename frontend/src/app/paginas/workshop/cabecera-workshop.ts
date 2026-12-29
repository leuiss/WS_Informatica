import {
  Component, ElementRef, LOCALE_ID, computed, effect, inject, input, signal, viewChild,
} from '@angular/core';
import { formatoEnChile } from '../../core/utilidades/fechas';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Autenticacion } from '../../core/servicios/autenticacion';
import { Workshops } from '../../core/servicios/workshops';
import { Contenido } from '../../core/servicios/contenido';
import { MarcoMedio } from '../../compartido/marco-medio/marco-medio';
import { CampoEditable } from '../../compartido/campo-editable/campo-editable';
import { DatosInscripcionWorkshop, InscripcionWorkshopDialogo, TITULO_INSCRIPCION_WORKSHOP } from './inscripcion-workshop';
import {
  MAXIMO_ENLACE_YOUTUBE, errorEnlaceYoutube, esEnlaceYoutube, sinMarcaDeTiempo,
} from '../../core/utilidades/youtube';
import { MAXIMOS_EDICION, MINIMOS_EDICION, Workshop, etiquetaEdicion } from '../../core/modelos';

const ANCHO_CABECERA_MEDIDA = 1012;
const PANTALLA_ANCHA = '(min-width: 1280px)';
const ESCRITORIO = '(min-width: 901px)';
const AUMENTO_CABECERA = 1.1;

/**
 * Cabecera de la página de una edición: la portada, el título, la fecha, el
 * lugar y los botones (inscribirse, la transmisión y la galería). Es parte de la página
 * (`Workshop`), que decide qué edición enseña y si se edita; va aparte
 * para que sus estilos y los del resto quepan cada uno en los 8 kB por
 * componente.
 */
@Component({
  selector: 'app-cabecera-workshop',
  imports: [
    RouterLink, MatButtonModule, MatIconModule, MatTooltipModule,
    MarcoMedio, CampoEditable,
  ],
  templateUrl: './cabecera-workshop.html',
  styleUrl: './cabecera-workshop.scss',
})
export class CabeceraWorkshop {
  readonly edicion = input.required<Workshop>();
  /** Si quien mira puede modificar esta edición y está en modo edición: lo sabe la página. */
  readonly editando = input.required<boolean>();

  private readonly auth = inject(Autenticacion);
  private readonly servicio = inject(Workshops);
  private readonly contenido = inject(Contenido);
  private readonly locale = inject(LOCALE_ID);
  private readonly ventanas = inject(MatDialog);

  protected readonly errorEnlaceYoutube = errorEnlaceYoutube;
  protected readonly maximoEnlace = MAXIMO_ENLACE_YOUTUBE;
  /** Los mismos que cuenta el guardado: lo resaltado es lo que bloquea. */
  protected readonly minimos = MINIMOS_EDICION;
  protected readonly maximos = MAXIMOS_EDICION;

  /**
   * Fila propia de la tabla: «Abrir o cerrar las inscripciones de un
   * workshop». Hoy coincide con la del contenido, pero puede dejar de hacerlo.
   */
  protected readonly puedeAlternarInscripciones = computed(
    () => this.auth.editando() && this.auth.puedeEn('instancia.inscripciones', this.edicion().id),
  );

  /** Fila «Abrir o cerrar las postulaciones de un workshop»: la misma que el botón del inicio. */
  protected readonly puedeAlternarPostulaciones = computed(
    () => this.auth.editando() && this.auth.puedeEn('instancia.postulaciones', this.edicion().id),
  );

  /** Para el aviso de edición privada: según lo guardado, como el menú, no según el ojo sin guardar. */
  protected readonly esPublica = computed(() => this.servicio.esPublicaGuardada(this.edicion().id));

  /** «Workshop», encima del nombre: fijo, fuera del modo edición. */
  protected readonly tituloFijo = computed(() => this.contenido.obtener('workshop.titulo'));

  /**
   * Lo que va en azul claro bajo el texto fijo: las dos últimas palabras del
   * nombre, la temporada y el año («Primavera 2026»). El principio, «Workshop»
   * en todas las ediciones, ya lo dice el texto fijo. Con dos palabras o
   * menos, entero.
   */
  protected readonly nombreDestacado = computed(() =>
    this.edicion().titulo.trim().split(/\s+/).slice(-2).join(' '),
  );

  /** Para el formulario de inscripción: «Workshop Primavera 2026», como en las listas. */
  private readonly nombreInscripcion = computed(() => etiquetaEdicion(this.edicion()));

  /**
   * El día y el mes de la tarjeta de la fecha, en la misma hora que la fecha
   * completa de al lado. El mes abreviado llega como «nov.»: sin el punto, que
   * en la tarjeta sobra.
   */
  protected readonly diaYMes = computed(() => ({
    dia: formatoEnChile(this.edicion().fecha, 'd', this.locale),
    mes: formatoEnChile(this.edicion().fecha, 'MMM', this.locale).replace('.', ''),
  }));

  /**
   * Enlace de la transmisión en vivo, solo si es de YouTube. Sin él, el botón
   * se enseña desactivado: así se sabe que habrá transmisión aunque todavía no
   * tenga dirección.
   */
  protected readonly enlaceTransmision = computed(() => {
    const enlace = this.edicion().enlaceYtb;
    return esEnlaceYoutube(enlace) ? sinMarcaDeTiempo(enlace) : null;
  });

  /**
   * `zoom` del interior de la cabecera, o `null` para no escalarlo.
   *
   * Desde 1280 px la cabecera sigue la maqueta, medida a ese ancho. Más ancha,
   * la portada crecía con la pantalla, pero los textos y los botones no: a
   * 1920 px la portada ocupaba media franja. Con `zoom` crece todo a la vez y
   * se ve igual a cualquier ancho. El 80 % no cambia: un porcentaje no se
   * escala, solo lo de dentro.
   */
  protected readonly escalaCabecera = signal<number | null>(null);
  protected readonly aumentoCabecera = AUMENTO_CABECERA;
  private readonly cabecera = viewChild<ElementRef<HTMLElement>>('cabecera');

  constructor() {
    // La escala se mide sobre la franja, que no lleva `zoom`: medir el interior
    // escalado daría su propio ancho de vuelta. Se mide ya al montarla y luego
    // con cada cambio de tamaño; el observador solo no basta, porque no avisa
    // mientras la pestaña no se pinta.
    effect((alLimpiar) => {
      const franja = this.cabecera()?.nativeElement;
      if (!franja) return;
      const ancha = window.matchMedia(PANTALLA_ANCHA);
      const escritorio = window.matchMedia(ESCRITORIO);
      const medir = () => {
        const margen = parseFloat(getComputedStyle(franja).getPropertyValue('--ws-panel-base-margen-lateral')) || 0;
        const escala = ((franja.clientWidth - 2 * margen) * 0.8) / ANCHO_CABECERA_MEDIDA;
        const ajuste = ancha.matches && escala > 1 ? escala : 1;
        this.escalaCabecera.set(escritorio.matches ? ajuste * AUMENTO_CABECERA : null);
      };
      medir();
      const observador = new ResizeObserver(medir);
      observador.observe(franja);
      alLimpiar(() => observador.disconnect());
    });
  }

  /**
   * «Inscribirse»: abre el formulario de inscripción a la edición. Con las
   * inscripciones cerradas el botón se ve desactivado pero sigue recibiendo
   * el clic (para enseñar el aviso), así que se descarta aquí. En modo edición
   * vale lo que hay en pantalla, sin guardar: se ve como quedará.
   */
  protected inscribirse(): void {
    const edicion = this.edicion();
    if (!edicion.inscripcionesAbiertas) return;
    this.ventanas.open<InscripcionWorkshopDialogo, DatosInscripcionWorkshop>(InscripcionWorkshopDialogo, {
      data: {
        workshopId: edicion.id, edicion: this.nombreInscripcion(),
        fecha: edicion.fecha, lugar: edicion.lugar,
      },
      // El ancho del diseño, boleto incluido, sin pasarse del de la pantalla.
      width: '680px',
      maxWidth: 'calc(100vw - 32px)',
      // Para alinear su desplegable de género (styles.scss).
      panelClass: 'ws-dialogo-inscripcion',
      ariaLabelledBy: TITULO_INSCRIPCION_WORKSHOP,
      // Al abrir, el foco va a la ventana y no a la cruz de cerrar, que es lo
      // primero que se puede pulsar.
      autoFocus: 'dialog',
    });
  }

  /**
   * «Cerrar Inscripciones» / «Abrir Inscripciones», como el botón de las
   * postulaciones del inicio: se aplica al guardar.
   */
  protected alternarInscripciones(): void {
    const edicion = this.edicion();
    this.servicio.actualizarEdicion(edicion.id, { inscripcionesAbiertas: !edicion.inscripcionesAbiertas });
  }

  /**
   * «Cerrar Postulaciones» / «Abrir Postulaciones»: el mismo campo que el botón
   * de la invitación a postular del inicio. Se aplica al guardar.
   */
  protected alternarPostulaciones(): void {
    const edicion = this.edicion();
    this.servicio.actualizarEdicion(edicion.id, { postulacionesAbiertas: !edicion.postulacionesAbiertas });
  }

  /** «Activar En Vivo» / «Desactivar En Vivo»: el halo de «Transmisión», que se aplica al guardar. */
  protected alternarEnVivo(): void {
    const edicion = this.edicion();
    this.servicio.actualizarEdicion(edicion.id, { enVivo: !edicion.enVivo });
  }

  protected actualizarEdicion(campo: keyof Workshop, valor: string): void {
    const edicion = this.edicion();
    // La fecha de una edición es obligatoria: borrarla no es un cambio válido.
    if (campo === 'fecha' && !valor) return;

    // Un enlace pegado suele traer espacios o un salto de línea al final, que
    // lo harían inválido; vacío, se quita y el botón vuelve a desactivarse.
    if (campo === 'enlaceYtb') {
      this.servicio.actualizarEdicion(edicion.id, { enlaceYtb: valor.trim() || null });
      return;
    }
    this.servicio.actualizarEdicion(edicion.id, { [campo]: valor });
  }
}
