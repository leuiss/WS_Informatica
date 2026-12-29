import { SetMetadata } from '@nestjs/common';

export const CLAVE_PUBLICO = 'esPublico';

/** Marca una ruta como accesible sin token. */
export const Publico = () => SetMetadata(CLAVE_PUBLICO, true);
