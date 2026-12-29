import {
  Component, ElementRef, LOCALE_ID, afterRenderEffect, computed, effect, inject, input, signal, untracked, viewChild,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Autenticacion } from '../../core/servicios/autenticacion';
import { Conversaciones } from '../../core/servicios/conversaciones';
import { esNoEncontrado, mensajeDeError } from '../../core/servicios/api';
import {
  MAXIMO_TEXTO_MENSAJE, MENSAJES_POR_LECTURA, MensajeConversacion, ROLES,
} from '../../core/modelos';
import { formatoEnChile } from '../../core/utilidades/fechas';
import {
  DatosConfirmacion, DialogoConfirmacion,
} from '../../compartido/dialogo-confirmacion/dialogo-confirmacion';

/** Cada cuánto se vuelve a pedir la conversación mientras la página está a la vista. */
const CADA = 6_000;

/** A cuántos píxeles del final de la lista se considera que se está leyendo lo último. */
const CERCA_DEL_FINAL = 48;

/** 403 (un equipo que ya no es suyo) o 404 (una organización de la que ya no es). */
function esSinAcceso(error: unknown): boolean {
  return esNoEncontrado(error) || (error instanceof HttpErrorResponse && error.status === 403);
}

/**
 * Una conversación de la organización previa: la global de la edición o la de
 * un equipo. Los mensajes van del más antiguo al más nuevo, con el formulario
 * debajo; la lista se vuelve a pedir cada pocos segundos mientras la página
 * está a la vista, como la sala en vivo. Escribir y borrar van al momento.
 */
@Component({
  selector: 'app-conversacion',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './conversacion.html',
  styleUrl: './conversacion.scss',
})
export class Conversacion {
  readonly workshopId = input.required<number>();
  /** `null`: la conversación global de la edición. */
  readonly equipoId = input<number | null>(null);
  readonly titulo = input('Conversación');
  readonly bajada = input('');
  readonly puedeEscribir = input(false);
  /** Si puede borrar los mensajes ajenos; los propios los borra siempre. */
  readonly puedeModerar = input(false);

  private readonly auth = inject(Autenticacion);
  private readonly conversaciones = inject(Conversaciones);
  private readonly ventanas = inject(MatDialog);
  private readonly locale = inject(LOCALE_ID);
  private readonly lista = viewChild<ElementRef<HTMLElement>>('lista');

  protected readonly maximo = MAXIMO_TEXTO_MENSAJE;

  protected readonly mensajes = signal<MensajeConversacion[] | null>(null);
  protected readonly error = signal('');
  protected readonly texto = signal('');
  protected readonly enviando = signal(false);
  protected readonly borrando = signal<ReadonlySet<number>>(new Set());

  /** Si llegó el máximo de una lectura: puede haber mensajes anteriores que no se ven. */
  protected readonly recortada = computed(() => (this.mensajes()?.length ?? 0) >= MENSAJES_POR_LECTURA);

  /** Si quien mira está al final de la lista: entonces baja sola con cada mensaje nuevo. */
  private alFinal = true;
  private enCurso = false;
  /**
   * La API dijo que ya no la puede leer (403 o 404): lo sacaron del equipo o
   * de la organización desde que abrió la página. Se deja de pedir.
   */
  private sinAcceso = false;

  constructor() {
    effect((alLimpiar) => {
      const workshopId = this.workshopId();
      const equipoId = this.equipoId();
      untracked(() => {
        this.mensajes.set(null);
        this.error.set('');
        this.alFinal = true;
        this.sinAcceso = false;
      });
      if (!workshopId) return;

      let vigente = true;
      let temporizador: ReturnType<typeof setTimeout> | undefined;
      const consultar = async () => {
        if (!vigente || this.sinAcceso) return;
        if (!document.hidden) await this.refrescar(workshopId, equipoId);
        clearTimeout(temporizador);
        if (vigente && !this.sinAcceso) temporizador = setTimeout(consultar, CADA);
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

    afterRenderEffect(() => {
      const total = this.mensajes()?.length ?? 0;
      const lista = this.lista()?.nativeElement;
      if (lista && total && this.alFinal) lista.scrollTop = lista.scrollHeight;
    });
  }

  private async refrescar(workshopId: number, equipoId: number | null): Promise<void> {
    if (this.enCurso) return;
    this.enCurso = true;
    try {
      this.mensajes.set(await this.conversaciones.listar(workshopId, equipoId));
      this.error.set('');
    } catch (error) {
      if (esSinAcceso(error)) {
        // Lo que ya no puede leer tampoco se queda en pantalla, y el perfil al
        // día quita el espacio del equipo si ya no es suyo.
        this.sinAcceso = true;
        this.mensajes.set(null);
        this.error.set(mensajeDeError(error, 'Ya no tienes acceso a esta conversación.'));
        void this.auth.actualizarPerfil();
        return;
      }
      // Un fallo de red se reintenta en la siguiente vuelta, con lo último que llegó.
      if (this.mensajes() === null) {
        this.error.set(mensajeDeError(error, 'No se pudo cargar la conversación.'));
      }
    } finally {
      this.enCurso = false;
    }
  }

  // ─── Lectura ──────────────────────────────────────────────────────────

  protected esPropio(mensaje: MensajeConversacion): boolean {
    return !!mensaje.autor && mensaje.autor.id === this.auth.usuario()?.id;
  }

  protected puedeBorrar(mensaje: MensajeConversacion): boolean {
    return this.esPropio(mensaje) || this.puedeModerar();
  }

  protected hora(mensaje: MensajeConversacion): string {
    return formatoEnChile(mensaje.fechaCreado, "d MMM, HH:mm", this.locale);
  }

  protected etiquetaRol(rol: string): string {
    return ROLES.find((r) => r.valor === rol)?.etiqueta ?? rol;
  }

  protected alDesplazar(lista: HTMLElement): void {
    this.alFinal = lista.scrollHeight - lista.scrollTop - lista.clientHeight < CERCA_DEL_FINAL;
  }

  // ─── Escribir y borrar (al momento) ───────────────────────────────────

  protected escribir(evento: Event): void {
    this.texto.set((evento.target as HTMLTextAreaElement).value);
  }

  /** Intro envía; Mayúsculas + Intro, un salto de línea. */
  protected alPulsar(evento: KeyboardEvent): void {
    if (evento.key !== 'Enter' || evento.shiftKey || evento.isComposing) return;
    evento.preventDefault();
    void this.enviar();
  }

  protected async enviar(): Promise<void> {
    const texto = this.texto().trim();
    if (!texto || this.enviando()) return;
    this.enviando.set(true);
    this.error.set('');
    try {
      const nuevo = await this.conversaciones.publicar(this.workshopId(), this.equipoId(), texto);
      this.alFinal = true;
      this.mensajes.update((lista) => [...(lista ?? []).filter((m) => m.id !== nuevo.id), nuevo]);
      this.texto.set('');
    } catch (error) {
      this.error.set(mensajeDeError(error, 'No se pudo enviar el mensaje. Inténtalo de nuevo.'));
      if (esSinAcceso(error)) void this.auth.actualizarPerfil();
    } finally {
      this.enviando.set(false);
    }
  }

  protected async borrar(mensaje: MensajeConversacion): Promise<void> {
    if (this.borrando().has(mensaje.id)) return;
    const confirmado = await firstValueFrom(this.ventanas.open<DialogoConfirmacion, DatosConfirmacion, boolean>(
      DialogoConfirmacion,
      {
        data: {
          titulo: '¿Borrar este mensaje?',
          mensaje: this.esPropio(mensaje)
            ? 'Desaparece para todos. No se puede deshacer.'
            : `Es de ${mensaje.autor?.nombreApellido ?? 'una cuenta eliminada'}: desaparece para todos. No se puede deshacer.`,
          confirmar: 'Borrar',
        },
        width: 'min(480px, 94vw)',
      },
    ).afterClosed());
    if (!confirmado) return;

    this.borrando.update((ids) => new Set(ids).add(mensaje.id));
    try {
      await this.conversaciones.eliminar(mensaje.id);
      this.mensajes.update((lista) => (lista ?? []).filter((m) => m.id !== mensaje.id));
    } catch (error) {
      this.error.set(mensajeDeError(error, 'No se pudo borrar el mensaje.'));
    } finally {
      this.borrando.update((ids) => new Set([...ids].filter((id) => id !== mensaje.id)));
    }
  }
}
