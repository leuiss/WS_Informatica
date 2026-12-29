import {
  ArgumentsHost, BadRequestException, Catch, ConflictException, ExceptionFilter, HttpException, HttpStatus, Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { QueryFailedError } from 'typeorm';

/**
 * Qué falta cuando una clave foránea apunta a algo que no existe, según la
 * tabla a la que apunta: el final del nombre de la restricción
 * (`fk_<tabla>_<columna>_<destino>_id`).
 */
const NO_EXISTE: Readonly<Record<string, string>> = {
  workshops: 'La edición indicada no existe',
  talleres: 'El taller indicado no existe',
  exposiciones: 'La exposición indicada no existe',
  usuarios: 'La cuenta indicada no existe',
  equipos: 'El equipo indicado no existe',
  hitos: 'El hito indicado no existe',
};

/**
 * Las restricciones únicas que pueden chocar entre dos peticiones simultáneas,
 * que pasan a la vez la comprobación del servicio. Las demás que se esperan ya
 * las traduce su servicio, con su propio aviso.
 */
const REPETIDO: Readonly<Record<string, string>> = {
  usuarios_correo_key: 'Ya hay una cuenta con ese correo',
  usuarios_auth0_id_key: 'Esa cuenta de Auth0 ya está enlazada con otra cuenta de la plataforma',
  contenidos_clave_key: 'Otra persona guardó ese contenido a la vez: recarga la página y vuelve a intentarlo',
  equipos_fk_workshop_nombre_key: 'Ya hay un equipo con ese nombre en esta edición',
};

/**
 * Los textos en inglés que ponen Nest y Multer por su cuenta, traducidos: un
 * identificador de la dirección que no es un número (`ParseIntPipe`), un
 * archivo que pasa del mayor límite de subida, un archivo en otro campo y una
 * dirección que no existe en la API.
 */
const EN_ESPANOL: readonly [RegExp, string][] = [
  [/^Validation failed \(numeric string is expected\)$/, 'El identificador de la dirección debe ser un número entero'],
  [/^File too large$/, 'El archivo pesa más de lo que admite la plataforma'],
  [/^Unexpected field/, 'El archivo debe enviarse en el campo «archivo»'],
  [/^Cannot (GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS) /, 'Esa dirección no existe en la API'],
];

/** Da una forma uniforme a todos los errores devueltos por la API. */
@Catch()
export class FiltroExcepciones implements ExceptionFilter {
  private readonly registro = new Logger('Excepciones');

  catch(original: unknown, host: ArgumentsHost): void {
    const contexto = host.switchToHttp();
    const respuesta = contexto.getResponse<Response>();
    const peticion = contexto.getRequest<Request>();
    const excepcion = this.traducirErrorDeBase(original);

    const estado =
      excepcion instanceof HttpException
        ? excepcion.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const detalle =
      excepcion instanceof HttpException
        ? excepcion.getResponse()
        : 'Error interno del servidor';

    if (estado >= 500) {
      this.registro.error(`${peticion.method} ${peticion.url}`, (excepcion as Error)?.stack);
    }

    respuesta.status(estado).json({
      exito: false,
      codigo: estado,
      ruta: peticion.url,
      marcaTiempo: new Date().toISOString(),
      error: { mensaje: this.traducir(this.extraerMensaje(detalle)) },
    });
  }

  /**
   * Las restricciones de PostgreSQL que rompe quien llama, y no el servidor,
   * responden con su código y su motivo en vez de un 500:
   *  · 23502, un campo obligatorio enviado como `null` (400). Los DTO de
   *    actualización no lo atrapan antes porque `@IsOptional()` deja pasar
   *    `null` igual que un campo ausente.
   *  · 23503, una clave foránea: al crear o cambiar algo, apunta a lo que no
   *    existe (400); al borrarlo, otros datos todavía dependen de ello (409).
   *  · 23505, una restricción única: casi siempre dos peticiones simultáneas
   *    que pasaron a la vez la comprobación del servicio (409).
   */
  private traducirErrorDeBase(excepcion: unknown): unknown {
    if (!(excepcion instanceof QueryFailedError)) return excepcion;
    const error = excepcion.driverError as { code?: string; column?: string; constraint?: string };

    switch (error.code) {
      case '23502':
        return new BadRequestException(
          error.column ? `El campo «${error.column}» es obligatorio` : 'Falta un dato obligatorio',
        );
      case '23503': {
        if (/^\s*delete\b/i.test(excepcion.query)) {
          return new ConflictException('No se puede borrar: otros datos todavía dependen de esto');
        }
        const destino = /_([a-z]+)_id$/.exec(error.constraint ?? '')?.[1] ?? '';
        return new BadRequestException(NO_EXISTE[destino] ?? 'Uno de los datos indicados no existe');
      }
      case '23505':
        return new ConflictException(REPETIDO[error.constraint ?? ''] ?? 'Ya existe un registro con esos mismos datos');
      default:
        return excepcion;
    }
  }

  /**
   * Nest guarda el texto en `message`, y en los errores de validación manda un
   * array con todos los fallos. Aquí se reduce a una sola frase bajo `mensaje`,
   * para que quien consuma la API lea siempre el motivo en el mismo sitio.
   */
  private extraerMensaje(detalle: unknown): string {
    if (typeof detalle === 'string') return detalle;

    const mensaje = (detalle as { message?: string | string[] })?.message;
    if (Array.isArray(mensaje)) return mensaje.join('. ');
    if (typeof mensaje === 'string') return mensaje;

    return 'Error en la petición';
  }

  private traducir(mensaje: string): string {
    return EN_ESPANOL.find(([patron]) => patron.test(mensaje))?.[1] ?? mensaje;
  }
}
