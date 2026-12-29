import {
  Component, ElementRef, LOCALE_ID, afterRenderEffect, computed, effect, inject, signal, viewChild,
} from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Vivo } from '../../core/servicios/vivo';
import { mensajeDeError } from '../../core/servicios/api';
import { MAXIMOS_PREGUNTA, MAXIMO_PREGUNTAS_POR_PERSONA, PreguntaVivo } from '../../core/modelos';
import { formatoEnChile } from '../../core/utilidades/fechas';
import { Captcha, MENSAJE_FALTA_CAPTCHA } from '../../compartido/captcha/captcha';
import { EstadoSala } from './estado-sala';

/** A cuántos píxeles del final de la lista se considera que se está leyendo lo último. */
const CERCA_DEL_FINAL = 48;

/** Una pregunta en blanco no es una pregunta: el servidor quita los espacios antes de medir. */
function conTexto(control: AbstractControl<string>): ValidationErrors | null {
  return control.value.trim() ? null : { vacia: true };
}

/**
 * El panel «Preguntas en vivo» de la página de una exposición, a la izquierda
 * de sus documentos: las preguntas en orden cronológico y, debajo, el
 * formulario para enviar una. Quien modera abre y cierra la sala desde su
 * cabecera, y oculta o marca como respondida cada pregunta. La estrella de la
 * exposición va aparte, en la esquina de su tarjeta (`EstrellaVivo`); las dos
 * piezas comparten la sala (`EstadoSala`).
 */
@Component({
  selector: 'app-sala-vivo',
  imports: [ReactiveFormsModule, MatButtonModule, MatIconModule, MatTooltipModule, Captcha],
  templateUrl: './sala-vivo.html',
  styleUrl: './sala-vivo.scss',
})
export class SalaVivo {
  protected readonly estado = inject(EstadoSala);
  private readonly vivo = inject(Vivo);
  private readonly locale = inject(LOCALE_ID);
  private readonly fb = inject(FormBuilder);
  private readonly captcha = viewChild(Captcha);
  private readonly lista = viewChild<ElementRef<HTMLElement>>('lista');

  protected readonly maximos = MAXIMOS_PREGUNTA;
  protected readonly maximoPorPersona = MAXIMO_PREGUNTAS_POR_PERSONA;

  protected readonly enviando = signal(false);
  /** Por qué no se envió la pregunta. */
  protected readonly error = signal<string | null>(null);

  protected readonly formulario = this.fb.nonNullable.group({
    texto: ['', [conTexto, Validators.maxLength(MAXIMOS_PREGUNTA.texto)]],
    nombre: ['', Validators.maxLength(MAXIMOS_PREGUNTA.nombre)],
  });

  /** Las que ve el público: visibles y respondidas. Quien modera ve también las ocultas. */
  protected readonly preguntasVisibles = computed(
    () => (this.estado.sala()?.preguntas ?? []).filter((p) => p.estado !== 'oculta').length,
  );

  /**
   * Si quien mira está al final de la lista. Mientras lo esté, la lista baja
   * sola con cada pregunta nueva, que llega abajo, junto al formulario; si
   * subió a leer otras, no se le mueve.
   */
  private alFinal = true;

  constructor() {
    // La estrella de la tarjeta usa la verificación de este panel.
    effect(() => this.estado.captcha.set(this.captcha()));

    afterRenderEffect(() => {
      const total = this.estado.sala()?.preguntas.length ?? 0;
      const lista = this.lista()?.nativeElement;
      if (lista && total && this.alFinal) lista.scrollTop = lista.scrollHeight;
    });
  }

  protected hora(pregunta: PreguntaVivo): string {
    return formatoEnChile(pregunta.fechaCreado, 'HH:mm', this.locale);
  }

  protected alDesplazar(lista: HTMLElement): void {
    this.alFinal = lista.scrollHeight - lista.scrollTop - lista.clientHeight < CERCA_DEL_FINAL;
  }

  protected async enviar(): Promise<void> {
    const sala = this.estado.sala();
    if (this.enviando() || !sala?.salaAbierta) return;
    this.error.set(null);
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }
    const captcha = this.captcha()?.token();
    if (!captcha) {
      this.error.set(MENSAJE_FALTA_CAPTCHA);
      return;
    }

    const { texto, nombre } = this.formulario.getRawValue();
    this.enviando.set(true);
    try {
      const pregunta = await this.vivo.preguntar(sala.exposicionId, { texto: texto.trim(), nombre: nombre.trim() || null }, captcha);
      // La propia pregunta se ve siempre, aunque se estuviera leyendo más arriba.
      this.alFinal = true;
      this.estado.agregarPregunta(pregunta);
      // El nombre se queda: quien pregunta otra vez no tiene que volver a escribirlo.
      this.formulario.controls.texto.reset('');
      this.estado.avisar('Pregunta enviada');
    } catch (error) {
      this.error.set(mensajeDeError(error, 'No se pudo enviar la pregunta. Inténtalo de nuevo.'));
      void this.estado.refrescar(sala.exposicionId);
    } finally {
      this.enviando.set(false);
      this.captcha()?.reiniciar();
    }
  }

  /** Ocultar o volver a mostrar. */
  protected alternarOculta(pregunta: PreguntaVivo): void {
    void this.estado.moderar(pregunta, pregunta.estado === 'oculta' ? 'visible' : 'oculta');
  }

  /** Marcar como respondida, o quitarle la marca. */
  protected alternarRespondida(pregunta: PreguntaVivo): void {
    void this.estado.moderar(pregunta, pregunta.estado === 'respondida' ? 'visible' : 'respondida');
  }
}
