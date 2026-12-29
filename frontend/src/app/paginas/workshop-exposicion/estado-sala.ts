import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Autenticacion } from '../../core/servicios/autenticacion';
import { Vivo } from '../../core/servicios/vivo';
import { esNoEncontrado, mensajeDeError } from '../../core/servicios/api';
import { EstadoPregunta, Exposicion, PreguntaVivo, SalaVivo } from '../../core/modelos';
import type { Captcha } from '../../compartido/captcha/captcha';

/** Cada cuánto se vuelve a pedir la sala: a menudo mientras está abierta, de vez en cuando si no. */
const CADA_ABIERTA = 5_000;
const CADA_CERRADA = 20_000;

/** Lo que dura un aviso breve. */
const DURACION_AVISO = 4000;

/**
 * La sala en vivo de la exposición que enseña la página, compartida por sus
 * dos piezas: la estrella, en la esquina de la tarjeta (`EstrellaVivo`), y el
 * panel de las preguntas, junto a los documentos (`SalaVivo`). Lo provee la
 * página (`WorkshopExposicion`), así que vive lo que vive ella.
 *
 * Pide la sala cada pocos segundos mientras la página está a la vista, y
 * vuelve a empezar si cambia la exposición o quién mira: quien modera recibe
 * también las preguntas ocultas. Nada de lo que hace espera a «Guardar
 * cambios»: pasa mientras la exposición ocurre.
 */
@Injectable()
export class EstadoSala {
  private readonly auth = inject(Autenticacion);
  private readonly vivo = inject(Vivo);
  private readonly aviso = inject(MatSnackBar);

  /** La exposición de la página; la fija ella con `seguir`. */
  private readonly fuente = signal<() => Exposicion | undefined>(() => undefined);
  readonly exposicion = computed(() => this.fuente()());
  /**
   * Solo el id: la exposición cambia de objeto con cada cambio en pantalla
   * (o al reflejar la sala en su tarjeta), y eso no debe reiniciar las consultas.
   */
  private readonly exposicionId = computed(() => this.exposicion()?.id);

  readonly sala = signal<SalaVivo | null>(null);
  readonly cambiandoSala = signal(false);
  readonly cambiandoEstrella = signal(false);
  /** Las preguntas con una moderación en curso: sus botones esperan. */
  readonly moderando = signal<ReadonlySet<number>>(new Set());

  /**
   * La verificación del panel: dar la estrella la pide, y su recuadro está en
   * el panel, junto al formulario. Lo registra `SalaVivo`.
   */
  readonly captcha = signal<Captcha | undefined>(undefined);

  /** Fila «Abrir o cerrar la sala en vivo de la exposición y moderar sus preguntas». */
  readonly puedeModerar = computed(() => {
    const exposicion = this.exposicion();
    return !!exposicion &&
      this.auth.puedeEditarActividad('expositor.vivo-gestionar', exposicion.fkWorkshop, exposicion.fkExpositor);
  });

  /**
   * El panel «Preguntas del público» se enseña en todas las exposiciones, con
   * preguntas o sin ellas, en cuanto llega la sala: sin ninguna, dice «Sin
   * preguntas realizadas».
   */
  readonly panelVisible = computed(() => this.sala() !== null);

  /**
   * La estrella de la tarjeta, en cambio, solo con al menos una estrella, para
   * todos (también para quien modera): un «0» no dice nada. La excepción es la
   * sala abierta, que la enseña siempre: es el botón con el que el público da
   * la suya, y sin ella nadie podría dar la primera.
   */
  readonly estrellaVisible = computed(() => {
    const sala = this.sala();
    return !!sala && (sala.salaAbierta || sala.estrellas >= 1);
  });

  private enCurso = false;

  constructor() {
    effect((alLimpiar) => {
      const id = this.exposicionId();
      this.auth.usuario();
      untracked(() => this.sala.set(null));
      if (!id || id <= 0) return;

      let vigente = true;
      let temporizador: ReturnType<typeof setTimeout> | undefined;
      const programar = () => {
        clearTimeout(temporizador);
        if (vigente) temporizador = setTimeout(consultar, this.sala()?.salaAbierta ? CADA_ABIERTA : CADA_CERRADA);
      };
      const consultar = async () => {
        if (!vigente) return;
        if (!document.hidden) await this.refrescar(id);
        programar();
      };
      const alVolver = () => {
        if (!document.hidden) void consultar();
      };

      untracked(() => void consultar());
      document.addEventListener('visibilitychange', alVolver);
      alLimpiar(() => {
        vigente = false;
        clearTimeout(temporizador);
        document.removeEventListener('visibilitychange', alVolver);
      });
    });
  }

  /** La exposición que sigue la sala: la de la página. */
  seguir(exposicion: () => Exposicion | undefined): void {
    this.fuente.set(exposicion);
  }

  /** Una pregunta recién enviada: entra al final de la lista y descuenta una de las que quedan. */
  agregarPregunta(pregunta: PreguntaVivo): void {
    this.sala.update((actual) => actual && {
      ...actual,
      preguntas: [...actual.preguntas.filter((p) => p.id !== pregunta.id), pregunta],
      preguntasRestantes: Math.max(0, actual.preguntasRestantes - 1),
    });
  }

  // ─── Público ──────────────────────────────────────────────────────────

  /** Dar la estrella pide la verificación del panel; quitarla, no. */
  async alternarEstrella(): Promise<void> {
    const sala = this.sala();
    if (this.cambiandoEstrella() || !sala?.salaAbierta) return;

    let token: string | null = null;
    if (!sala.miEstrella) {
      token = this.captcha()?.token() ?? null;
      if (!token) {
        this.avisar('Completa la verificación del panel «Preguntas en vivo» antes de dar tu estrella.');
        return;
      }
    }

    this.cambiandoEstrella.set(true);
    try {
      const recuento = token
        ? await this.vivo.darEstrella(sala.exposicionId, token)
        : await this.vivo.quitarEstrella(sala.exposicionId);
      this.sala.update((actual) => actual && { ...actual, ...recuento });
    } catch (error) {
      this.avisar(mensajeDeError(error, 'No se pudo guardar tu estrella. Inténtalo de nuevo.'));
      void this.refrescar(sala.exposicionId);
    } finally {
      this.cambiandoEstrella.set(false);
      if (token) this.captcha()?.reiniciar();
    }
  }

  // ─── Moderación ───────────────────────────────────────────────────────

  async alternarSala(): Promise<void> {
    const sala = this.sala();
    if (!sala || this.cambiandoSala()) return;
    this.cambiandoSala.set(true);
    try {
      const salaAbierta = await this.vivo.fijarSala(sala.exposicionId, !sala.salaAbierta);
      this.sala.update((actual) => actual && { ...actual, salaAbierta });
      this.avisar(salaAbierta
        ? 'Sala abierta: el público ya puede enviar preguntas y dar su estrella'
        : 'Sala cerrada: ya no se reciben preguntas ni estrellas');
    } catch (error) {
      this.avisar(mensajeDeError(error, 'No se pudo cambiar la sala. Inténtalo de nuevo.'));
    } finally {
      this.cambiandoSala.set(false);
    }
  }

  async moderar(pregunta: PreguntaVivo, estado: EstadoPregunta): Promise<void> {
    if (this.moderando().has(pregunta.id)) return;
    this.moderando.update((ids) => new Set(ids).add(pregunta.id));
    try {
      const moderada = await this.vivo.moderar(pregunta.id, estado);
      this.sala.update((actual) => actual && {
        ...actual,
        preguntas: actual.preguntas.map((p) => (p.id === moderada.id ? moderada : p)),
      });
    } catch (error) {
      this.avisar(mensajeDeError(error, 'No se pudo moderar la pregunta. Inténtalo de nuevo.'));
    } finally {
      this.moderando.update((ids) => new Set([...ids].filter((id) => id !== pregunta.id)));
    }
  }

  // ─── Internos ─────────────────────────────────────────────────────────

  async refrescar(id: number): Promise<void> {
    if (this.enCurso) return;
    this.enCurso = true;
    try {
      this.sala.set(await this.vivo.ver(id));
    } catch (error) {
      // Una exposición que ya no se puede ver no tiene sala; un fallo de red,
      // se reintenta en la siguiente vuelta con lo último que llegó.
      if (esNoEncontrado(error) || (error instanceof HttpErrorResponse && error.status === 403)) {
        this.sala.set(null);
      }
    } finally {
      this.enCurso = false;
    }
  }

  avisar(mensaje: string): void {
    this.aviso.open(mensaje, 'Cerrar', { duration: DURACION_AVISO });
  }
}
