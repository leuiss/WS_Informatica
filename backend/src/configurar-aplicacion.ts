import { BadRequestException, ValidationError, ValidationPipe } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { FiltroExcepciones } from './common/filtros/filtro-excepciones';
import { InterceptorRespuesta } from './common/interceptores/interceptor-respuesta';

export const PROXIES_DE_CONFIANZA = 'loopback, linklocal, uniquelocal';

/**
 * Los motivos de una validación fallida, en español.
 *
 * Los de cada campo ya vienen escritos en sus DTO. Quedan dos que pone el
 * propio `ValidationPipe`, en inglés: un campo que el DTO no declara
 * (`forbidNonWhitelisted`) y un cuerpo que no es un objeto.
 */
function motivosDe(errores: ValidationError[], prefijo = ''): string[] {
  return errores.flatMap((error) => {
    const campo = `${prefijo}${error.property}`;
    const propios = Object.entries(error.constraints ?? {}).map(([restriccion, texto]) => {
      if (restriccion === 'whitelistValidation') return `No se admite el campo «${campo}»`;
      if (restriccion === 'unknownValue') return 'El cuerpo de la petición no es válido';
      return texto;
    });
    return [...propios, ...motivosDe(error.children ?? [], `${campo}.`)];
  });
}

export function configurarAplicacion(app: NestExpressApplication): void {
  app.setGlobalPrefix('api');
  app.set('trust proxy', PROXIES_DE_CONFIANZA);
  // Sin la cabecera `X-Powered-By: Express`: no aporta nada y anuncia el servidor.
  app.disable('x-powered-by');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
      exceptionFactory: (errores) => new BadRequestException(motivosDe(errores)),
    }),
  );

  app.useGlobalFilters(new FiltroExcepciones());
  app.useGlobalInterceptors(new InterceptorRespuesta());
}
