const MINUTO = 60_000;

export interface LimitePeticiones {
  limit: number;
  ttl: number;
}

export const LIMITES_PETICIONES = {
  inscripcion: { limit: 200, ttl: MINUTO },
  postulacion: { limit: 30, ttl: 10 * MINUTO },
  medios: { limit: 120, ttl: 10 * MINUTO },
  // La sala en vivo: un auditorio entero sale por la misma IP de la
  // universidad. Lo que frena a un programa es el captcha y el tope de
  // preguntas por navegador; esto solo pone un techo.
  vivo: { limit: 600, ttl: 10 * MINUTO },
  // Mensajes de las conversaciones de la organización: por cuenta, no por IP.
  mensajes: { limit: 30, ttl: MINUTO },
  // Subidas al espacio de un equipo, también por cuenta: el tope de archivos
  // por equipo no frena a quien sube y borra en bucle.
  archivosEquipo: { limit: 60, ttl: 10 * MINUTO },
} as const satisfies Record<string, LimitePeticiones>;

export const MENSAJE_DEMASIADAS_PETICIONES =
  'Has enviado demasiadas solicitudes seguidas. Espera unos minutos y vuelve a intentarlo.';
