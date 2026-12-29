import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export const CABECERA_CAPTCHA = 'x-captcha';

const VERIFICACION_TURNSTILE = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const ESPERA_MAXIMA = 10_000;

@Injectable()
export class Captcha {
  private readonly registro = new Logger(Captcha.name);
  private avisado = false;

  constructor(private readonly config: ConfigService) {}

  private get secreto(): string {
    return this.config.get<string>('captcha.secreto') ?? '';
  }

  get configurado(): boolean {
    return Boolean(this.secreto) && !this.config.get<boolean>('modoLocal');
  }

  async verificar(token: string | undefined, ip: string | undefined): Promise<boolean> {
    if (!this.configurado) {
      if (!this.avisado) {
        this.registro.warn('CAPTCHA_SECRETO no está configurado: los formularios públicos no comprueban el captcha.');
        this.avisado = true;
      }
      return true;
    }
    if (!token) return false;

    const cuerpo = new URLSearchParams({ secret: this.secreto, response: token });
    if (ip) cuerpo.set('remoteip', ip);

    let respuesta: Response;
    try {
      respuesta = await fetch(VERIFICACION_TURNSTILE, {
        method: 'POST',
        body: cuerpo,
        signal: AbortSignal.timeout(ESPERA_MAXIMA),
      });
    } catch (error) {
      this.registro.error(`No se pudo contactar con Turnstile: ${(error as Error).message}`);
      throw new ServiceUnavailableException(
        'No se pudo comprobar la verificación en este momento. Inténtalo de nuevo en unos minutos.',
      );
    }

    const datos = (await respuesta.json().catch(() => ({}))) as {
      success?: boolean;
      'error-codes'?: string[];
    };
    if (datos.success !== true) {
      this.registro.warn(`Captcha rechazado: ${(datos['error-codes'] ?? []).join(', ') || respuesta.status}`);
    }
    return datos.success === true;
  }
}
