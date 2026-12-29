/**
 * Entorno de la compilación de producción (`ng build`): lo pone en lugar de
 * `environment.ts` el `fileReplacements` de `angular.json`.
 *
 * La API va por ruta relativa porque Nginx la sirve en el mismo dominio
 * (`nginx.conf`).
 */
declare const AUTH0_DOMINIO: string;
declare const AUTH0_CLIENTE_ID: string;
declare const AUTH0_AUDIENCIA: string;
declare const CAPTCHA_CLAVE_SITIO: string;

export const environment = {
  apiUrl: '/api',
  modoLocal: false,

  /** Valores del tenant de producción. Ver `environment.ts` para el detalle. */
  auth0: {
    dominio: AUTH0_DOMINIO,
    clienteId: AUTH0_CLIENTE_ID,
    audiencia: AUTH0_AUDIENCIA,
  },

  captcha: {
    claveSitio: CAPTCHA_CLAVE_SITIO,
  },
};
