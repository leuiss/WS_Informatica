/** Configuración tipada leída desde variables de entorno. */
export const configuracion = () => ({
  puerto: parseInt(process.env.PUERTO ?? '3000', 10),

  baseDatos: {
    host: process.env.DB_HOST ?? 'localhost',
    puerto: parseInt(process.env.DB_PUERTO ?? '5432', 10),
    usuario: process.env.DB_USUARIO ?? 'workshop',
    clave: process.env.DB_CLAVE ?? 'workshop',
    nombre: process.env.DB_NOMBRE ?? 'workshop_db',
    registro: process.env.DB_REGISTRO === 'true',
  },

  /**
   * Auth0 solo autentica: el rol lo decide `usuarios.rol` de la base de datos,
   * no un claim del token. Así un cambio de rol surte efecto en la siguiente
   * petición, sin esperar a que caduque la sesión.
   */
  auth0: {
    // Validación del token
    dominio: process.env.AUTH0_DOMINIO ?? '',
    audiencia: process.env.AUTH0_AUDIENCIA ?? '',
    // Alta de usuarios desde la plataforma (Management API)
    m2mClienteId: process.env.AUTH0_M2M_CLIENTE_ID ?? '',
    m2mClienteSecreto: process.env.AUTH0_M2M_CLIENTE_SECRETO ?? '',
    conexion: process.env.AUTH0_CONEXION ?? 'Username-Password-Authentication',
  },

  captcha: {
    secreto: process.env.CAPTCHA_SECRETO ?? '',
  },

  // Los tipos de archivo que admiten el repositorio, los adjuntos y los espacios
  // de los equipos. Lo que puede pesar cada uno es `LIMITES_SUBIDA`
  // (common/limites-subida.ts). El frontend repite esta lista
  // (`EXTENSIONES_SUBIDA.documento` en core/modelos/limites-subida.modelo.ts) y
  // no deja agregar otros: si cambia aquí, cambia también allí.
  archivos: {
    extensionesPermitidas: ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'txt', 'png', 'jpg', 'jpeg', 'ico', 'zip', 'mp4'],
  },

  corsOrigen: process.env.CORS_ORIGEN ?? 'http://localhost:4200',

  modoLocal: process.env.MODO_LOCAL === 'true' && process.env.NODE_ENV !== 'production',
});
