import { Logger } from '@nestjs/common';

const REQUERIDAS = ['DB_HOST', 'DB_PUERTO', 'DB_USUARIO', 'DB_CLAVE', 'DB_NOMBRE'];

/** Valida que existan las variables imprescindibles. */
export function validarEntorno(config: Record<string, unknown>) {
  const faltantes = REQUERIDAS.filter((clave) => !config[clave]);

  if (faltantes.length) {
    throw new Error(
      `Faltan variables de entorno obligatorias: ${faltantes.join(', ')}. ` +
        'Copia .env.example a .env y complétalas.',
    );
  }

  const modoLocal = config['MODO_LOCAL'] === 'true';

  if (modoLocal && config['NODE_ENV'] === 'production') {
    throw new Error(
      'MODO_LOCAL no se puede activar en producción: cualquiera entraría con el correo de una cuenta, sin contraseña.',
    );
  }

  if (modoLocal) {
    Logger.warn(
      'Modo local activo: se entra con el correo de una cuenta, sin Auth0, y no se comprueba el captcha. Solo para desarrollo.',
      'Configuración',
    );
    return config;
  }

  const faltaAuth0 = !config['AUTH0_DOMINIO'] || !config['AUTH0_AUDIENCIA'];

  // En producción sin Auth0 nadie podría entrar, ni siquiera el administrador:
  // mejor no arrancar que quedarse con una plataforma de solo lectura.
  if (faltaAuth0 && config['NODE_ENV'] === 'production') {
    throw new Error(
      'Faltan AUTH0_DOMINIO y/o AUTH0_AUDIENCIA. Sin ellas nadie puede autenticarse.',
    );
  }

  if (!config['CAPTCHA_SECRETO'] && config['NODE_ENV'] === 'production') {
    throw new Error(
      'Falta CAPTCHA_SECRETO. Sin él, los formularios públicos quedan sin protección contra el abuso.',
    );
  }

  const datosM2m = [config['AUTH0_M2M_CLIENTE_ID'], config['AUTH0_M2M_CLIENTE_SECRETO']].filter(Boolean).length;

  if (datosM2m < 2 && config['NODE_ENV'] === 'production') {
    throw new Error(
      'Faltan AUTH0_M2M_CLIENTE_ID y/o AUTH0_M2M_CLIENTE_SECRETO. Sin ellas, dar de alta a alguien no le crea la cuenta en Auth0 ni el enlace para su contraseña.',
    );
  }

  if (datosM2m === 1) {
    Logger.warn(
      'Solo está una de AUTH0_M2M_CLIENTE_ID y AUTH0_M2M_CLIENTE_SECRETO: las altas no crearán la cuenta en Auth0.',
      'Configuración',
    );
  }

  if (faltaAuth0) {
    Logger.warn(
      'Auth0 no está configurado — los endpoints protegidos rechazarán todas las peticiones.',
      'Configuración',
    );
  }

  return config;
}
