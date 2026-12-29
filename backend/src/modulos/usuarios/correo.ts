import { FindOperator, Raw } from 'typeorm';

/**
 * Compara un correo sin distinguir mayúsculas y sin comodines.
 *
 * `ILike` no servía: trata `_` y `%` como comodines, y «juan_perez@…» daba
 * por igual a «juanxperez@…». Al enlazar una cuenta de Auth0 eso entregaba la
 * fila de otra persona, y al dar de alta inventaba un correo repetido.
 */
export function correoIgual(correo: string): FindOperator<string> {
  return Raw((columna) => `LOWER(${columna}) = LOWER(:correo)`, { correo: correo.trim() });
}
