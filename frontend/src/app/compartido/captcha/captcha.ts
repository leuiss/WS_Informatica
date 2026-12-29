import { Component, DestroyRef, ElementRef, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { environment } from '../../../environments/environment';
import { Turnstile, cargarTurnstile } from '../../core/utilidades/captcha';

export const MENSAJE_FALTA_CAPTCHA = 'Completa la verificación antes de enviar.';

const TOKEN_LOCAL = 'modo-local';

@Component({
  selector: 'app-captcha',
  templateUrl: './captcha.html',
  styleUrl: './captcha.scss',
  host: { '[class.captcha--local]': 'modoLocal' },
})
export class Captcha {
  readonly token = signal<string | null>(null);
  protected readonly error = signal('');
  protected readonly modoLocal = environment.modoLocal;

  private readonly contenedor = viewChild.required<ElementRef<HTMLElement>>('contenedor');
  private turnstile: Turnstile | null = null;
  private widget: string | null = null;
  private destruido = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      if (this.widget) this.turnstile?.remove(this.widget);
    });
    afterNextRender(() => void this.mostrar());
  }

  reiniciar(): void {
    this.token.set(environment.modoLocal ? TOKEN_LOCAL : null);
    if (this.widget) this.turnstile?.reset(this.widget);
  }

  private async mostrar(): Promise<void> {
    if (environment.modoLocal) {
      this.token.set(TOKEN_LOCAL);
      return;
    }

    const claveSitio = environment.captcha.claveSitio;
    if (!claveSitio) {
      this.error.set('La verificación no está configurada: no se puede enviar el formulario.');
      return;
    }

    try {
      this.turnstile = await cargarTurnstile();
    } catch {
      this.error.set('No se pudo cargar la verificación. Revisa tu conexión y recarga la página.');
      return;
    }
    if (this.destruido) return;

    this.widget = this.turnstile.render(this.contenedor().nativeElement, {
      sitekey: claveSitio,
      language: 'es',
      theme: 'light',
      size: 'flexible',
      callback: (token) => {
        this.token.set(token);
        this.error.set('');
      },
      'expired-callback': () => this.token.set(null),
      'error-callback': () => {
        this.token.set(null);
        this.error.set('La verificación falló. Vuelve a intentarlo.');
      },
    });
  }
}
