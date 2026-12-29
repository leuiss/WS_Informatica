import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsBoolean, ValidationOptions } from 'class-validator';

/**
 * Un sí/no: `true` o `false`, o su texto, «true» o «false», que es como llega
 * en un `multipart/form-data`, donde todo viaja como texto.
 *
 * Con `@IsBoolean` sola no basta: la conversión implícita del `ValidationPipe`
 * (main.ts) pasa antes cualquier valor por `Boolean()`, y «false», «no» o un
 * texto cualquiera llegaban como `true`. Aquí se lee el valor de `obj` y no de
 * `value`, porque a `value` ya le aplicaron esa conversión. Lo que no es
 * ninguno de los cuatro valores llega intacto a `@IsBoolean`, que lo rechaza.
 */
export function EsBooleano(opciones?: ValidationOptions): PropertyDecorator {
  return applyDecorators(
    Transform(({ obj, key }) => {
      const original = (obj as Record<string, unknown>)[key];
      if (original === 'true') return true;
      if (original === 'false') return false;
      return original;
    }),
    IsBoolean(opciones),
  );
}
