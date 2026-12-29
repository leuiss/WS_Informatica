export const environment = {
  apiUrl: 'http://localhost:3000/api',
  modoLocal: true,

  /**
   * Auth0. `dominio` y `clienteId` son públicos por diseño: viajan en el
   * navegador en cada inicio de sesión. El secreto del cliente NO va aquí,
   * vive solo en el backend.
   *
   * `audiencia` debe coincidir con el identificador de la API en Auth0.
   * Sin ella, Auth0 entrega un token opaco en vez de un JWT y el backend
   * no puede validarlo: es el fallo más habitual al integrar.
   */
  auth0: {
    dominio: 'dev-k75yqt0fnxtvo4ry.us.auth0.com',
    clienteId: 'QNkeq9Nrh9Pbs0E3DyjOnoLzBVTzrvT7',
    audiencia: 'https://api.workshop.uach.cl',
  },

  captcha: {
    claveSitio: '1x00000000000000000000BB',
  },
};
