import {
  Component, ElementRef, computed, effect, inject, input, signal, untracked, viewChild,
} from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatButtonModule } from '@angular/material/button';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Autenticacion } from '../../core/servicios/autenticacion';
import { Medios, TipoMedio } from '../../core/servicios/medios';
import { ANCHOS_MEDIO, urlReducida } from '../../core/utilidades/medio-reducido';

/**
 * Recuadro de una imagen o un video que se puede cambiar en el modo edición.
 *
 * Enseña el medio de su `clave`: el subido, el de fábrica o, sin ninguno, el
 * marcador de imagen o `[ Video ]`. El medio cubre el recuadro recortando lo
 * que sobra, sin deformarse (`object-fit: cover`), en 4:3 la imagen y 16:9 el
 * video. En edición lleva los botones de subir, reemplazar y quitar o
 * restaurar, y debajo el pie con el archivo o el límite de peso.
 *
 * Tres formas, según quien lo usa:
 * - normal: las imágenes del inicio y las portadas de las ediciones;
 * - `fondo`: cubre su contenedor, sin marco (la portada del inicio);
 * - `circular`: foto pequeña y redonda (expositores y talleristas).
 *
 * El aspecto lo afinan las páginas con propiedades CSS: `--marco-fondo`,
 * `--marco-borde`, `--marco-radio`, `--marco-sombra`, `--marco-filtro`,
 * `--marco-anillo` y `--marco-anillo-grosor` (marco-medio.scss).
 */
@Component({
  selector: 'app-marco-medio',
  imports: [MatIconModule, MatButtonModule, MatTooltipModule],
  templateUrl: './marco-medio.html',
  styleUrl: './marco-medio.scss',
  host: {
    '[class.marco-medio--fondo]': 'fondo()',
  },
})
export class MarcoMedio {
  /** Identificador estable del recuadro, p. ej. `inicio.portada`. */
  readonly clave = input.required<string>();
  /**
   * El único video (`inicio.que-es.video`) se reproduce solo, en silencio, en
   * bucle y sin barra: es un fondo animado.
   */
  readonly tipo = input<TipoMedio>('imagen');
  /** Oculta los controles cuando el usuario no puede editar. */
  readonly editable = input(true);
  /**
   * Foto de perfil pequeña y redonda, con anillo de color: los botones, en
   * pequeño, y sin pie salvo para un error. El color lo pone el contenedor con
   * `--marco-anillo`, y el grosor con `--marco-anillo-grosor` (3 px; con 0, sin
   * anillo).
   */
  readonly circular = input(false);
  /** Cubre el contenedor en lugar de respetar la proporción fija. */
  readonly fondo = input(false);

  protected readonly auth = inject(Autenticacion);
  protected readonly medios = inject(Medios);

  protected readonly error = signal('');
  protected readonly cargando = signal(false);

  protected readonly medio = computed(() => this.medios.obtener(this.clave(), this.tipo()));

  /**
   * Lo que pinta el `<img>`: un medio subido, reducido al ancho de su forma
   * (redonda, normal o de fondo) y no el original, que puede medir 1600 px
   * para una foto de 100. `medio().url` sigue siendo el original: con él se
   * pide su peso para el pie.
   */
  protected readonly src = computed(() => {
    const medio = this.medio();
    if (!medio) return null;
    const ancho = this.circular() ? ANCHOS_MEDIO.foto : this.fondo() ? ANCHOS_MEDIO.portada : ANCHOS_MEDIO.recuadro;
    return urlReducida(medio.url, ancho);
  });
  /** Distingue el archivo subido del que trae la plataforma de fábrica. */
  protected readonly esPropio = computed(() => this.medios.esPropio(this.clave()));
  protected readonly tienePorDefecto = computed(() => this.medios.tienePorDefecto(this.clave()));
  protected readonly enEdicion = computed(() => this.auth.editando() && this.editable());
  protected readonly aceptar = computed(() =>
    this.tipo() === 'video' ? 'video/*' : 'image/*',
  );
  /** «1.6 MB», «20 MB»: para el pie del recuadro vacío. */
  protected readonly limite = computed(() => this.medios.limiteTexto(this.tipo()));

  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');

  constructor() {
    // El peso de lo ya guardado no está en la base de datos: se pide solo
    // cuando el pie va a enseñarlo (en edición y sin la foto redonda).
    effect(() => {
      const medio = this.medio();
      if (!this.enEdicion() || this.circular() || !medio || medio.nombre || medio.pesoMb !== null) return;
      untracked(() => this.medios.pedirPeso(medio.url));
    });

    // El navegador detiene los videos de una pestaña en segundo plano y no
    // siempre los reanuda al volver. Sin barra de reproducción el visitante no
    // tiene cómo, y el video quedaría congelado; por eso, al volver a estar
    // visible la página, se reanuda solo.
    effect((alLimpiar) => {
      const video = this.video()?.nativeElement;
      if (!video) return;

      const reanudar = () => {
        if (document.visibilityState !== 'visible' || !video.paused) return;
        // Si aun así lo rechaza, se queda en el fotograma actual: no hay nada
        // mejor que hacer y no merece un aviso.
        video.play().catch(() => undefined);
      };

      document.addEventListener('visibilitychange', reanudar);
      alLimpiar(() => document.removeEventListener('visibilitychange', reanudar));
    });
  }

  protected async alSeleccionar(evento: Event): Promise<void> {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0];
    if (!archivo) return;

    this.cargando.set(true);
    this.error.set(await this.medios.subir(this.clave(), this.tipo(), archivo));
    this.cargando.set(false);
    entrada.value = '';
  }

  protected quitar(): void {
    this.medios.quitar(this.clave());
    this.error.set('');
  }
}
