import {
  ApplicationConfig, LOCALE_ID, inject, provideAppInitializer, provideBrowserGlobalErrorListeners,
  provideZoneChangeDetection,
} from '@angular/core';
import {
  provideRouter, withComponentInputBinding, withInMemoryScrolling, withRouterConfig,
} from '@angular/router';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';
import { registerLocaleData } from '@angular/common';
import localeEs from '@angular/common/locales/es-CL';
import { DomSanitizer } from '@angular/platform-browser';
import { MatIconRegistry } from '@angular/material/icon';
import { provideAuth0 } from '@auth0/auth0-angular';

import { routes } from './app.routes';
import { sesionCaducadaInterceptor, tokenDeSesionInterceptor } from './core/guards/acceso';
import { environment } from '../environments/environment';
import { proveedoresSesionLocal } from './core/sesion-local/proveedores';

registerLocaleData(localeEs, 'es-CL');

/** Nombre con el que se usa cada icono de `public/iconos` → su archivo. */
const ICONOS_PROPIOS: Record<string, string> = {
  papelera: 'trash-x.svg',
  calendario: 'calendar-event.svg',
  ubicacion: 'map-pin.svg',
  persona: 'user.svg',
  foto: 'photo.svg',
  'quitar-foto': 'photo-x.svg',
  'sin-foto': 'photo-question.svg',
  'quitar-video': 'video-off.svg',
  exposicion: 'presentation.svg',
  facebook: 'brand-facebook-2.svg',
  instagram: 'brand-instagram-2.svg',
  youtube: 'brand-youtube-2.svg',
  web: 'world-www.svg',
  edificio: 'building.svg',
  direccion: 'map-pin-2.svg',
  telefono: 'phone-2.svg',
  correo: 'mail-2.svg',
  localidad: 'send.svg',
  taller: 'pick.svg',
  // Subir o reemplazar el video, como `foto` en las imágenes.
  video: 'video.svg',
  lapiz: 'pencil.svg',
  portapapeles: 'clipboard-check.svg',
  'flecha-izquierda': 'caret-left.svg',
  'flecha-derecha': 'caret-right.svg',
  // Toda descarga de un archivo o documento lleva este.
  descarga: 'download.svg',
};

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(
      routes,
      withComponentInputBinding(),
      withInMemoryScrolling({ scrollPositionRestoration: 'top', anchorScrolling: 'enabled' }),
      // Cuando el modo edición frena el botón «atrás», el historial vuelve a
      // donde estaba. Con 'replace' (lo de fábrica) se perdería una entrada.
      withRouterConfig({ canceledNavigationResolution: 'computed' }),
    ),
    provideHttpClient(withFetch(), withInterceptors([tokenDeSesionInterceptor, sesionCaducadaInterceptor])),
    environment.modoLocal
      ? proveedoresSesionLocal()
      : provideAuth0({
          domain: environment.auth0.dominio,
          clientId: environment.auth0.clienteId,
          useRefreshTokens: true,
          useRefreshTokensFallback: true,
          cacheLocation: 'localstorage',
          authorizationParams: {
            // Sin `audience` Auth0 emite un token opaco que el backend no puede validar.
            audience: environment.auth0.audiencia,
            redirect_uri: window.location.origin,
          },
        }),
    provideAnimationsAsync(),
    // Iconos propios, para `<mat-icon svgIcon="…">`. Así el SVG se inserta en
    // la página y sus colores se pueden cambiar desde CSS; con un `<img>`
    // quedarían fijos los del archivo.
    provideAppInitializer(() => {
      const registro = inject(MatIconRegistry);
      const sanitizador = inject(DomSanitizer);
      // Los iconos por nombre (`<mat-icon>menu</mat-icon>`) salen de Material
      // Symbols, que se carga en `index.html`; sin esto, `mat-icon` pediría la
      // clase de la fuente antigua (Material Icons), que ya no se descarga.
      registro.setDefaultFontSetClass('material-symbols-outlined', 'mat-ligature-font');
      for (const [nombre, archivo] of Object.entries(ICONOS_PROPIOS)) {
        registro.addSvgIcon(nombre, sanitizador.bypassSecurityTrustResourceUrl(`/iconos/${archivo}`));
      }
    }),
    { provide: LOCALE_ID, useValue: 'es-CL' },
  ],
};
