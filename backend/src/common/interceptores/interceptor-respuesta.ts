import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, map } from 'rxjs';

export interface RespuestaApi<T> {
  exito: true;
  datos: T;
  marcaTiempo: string;
}

/** Envuelve toda respuesta correcta en un sobre uniforme. */
@Injectable()
export class InterceptorRespuesta<T> implements NestInterceptor<T, RespuestaApi<T>> {
  intercept(_contexto: ExecutionContext, siguiente: CallHandler<T>): Observable<RespuestaApi<T>> {
    return siguiente.handle().pipe(
      map((datos) => ({
        exito: true as const,
        datos,
        marcaTiempo: new Date().toISOString(),
      })),
    );
  }
}
