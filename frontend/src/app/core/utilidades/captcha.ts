export const CABECERA_CAPTCHA = 'X-Captcha';

const SCRIPT_TURNSTILE = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

export interface OpcionesTurnstile {
  sitekey: string;
  language?: string;
  theme?: 'light' | 'dark' | 'auto';
  size?: 'normal' | 'flexible' | 'compact';
  callback?: (token: string) => void;
  'expired-callback'?: () => void;
  'error-callback'?: () => void;
}

export interface Turnstile {
  render(contenedor: HTMLElement, opciones: OpcionesTurnstile): string;
  reset(widget: string): void;
  remove(widget: string): void;
}

let carga: Promise<Turnstile> | null = null;

export function cargarTurnstile(): Promise<Turnstile> {
  carga ??= new Promise<Turnstile>((resolver, rechazar) => {
    const script = document.createElement('script');
    script.src = SCRIPT_TURNSTILE;
    script.async = true;
    script.onload = () => {
      const turnstile = (window as { turnstile?: Turnstile }).turnstile;
      if (turnstile) resolver(turnstile);
      else rechazar(new Error('Turnstile no quedó disponible'));
    };
    script.onerror = () => {
      script.remove();
      rechazar(new Error('No se pudo cargar Turnstile'));
    };
    document.head.append(script);
  }).catch((error: unknown) => {
    carga = null;
    throw error;
  });
  return carga;
}
