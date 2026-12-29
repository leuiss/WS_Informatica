import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { mensaje } from '../validadores/mensajes';

/** Parámetros de paginación y búsqueda compartidos por los listados. */
export class PaginacionDto {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional() @IsInt(mensaje.entero('La página')) @Min(1, mensaje.minimo('La página'))
  pagina: number = 1;

  @ApiPropertyOptional({ default: 10, maximum: 100 })
  @IsOptional() @IsInt(mensaje.entero('El límite por página'))
  @Min(1, mensaje.minimo('El límite por página')) @Max(100, mensaje.tope('El límite por página'))
  limite: number = 10;

  @ApiPropertyOptional({ description: 'Texto libre de búsqueda' })
  @IsOptional() @IsString(mensaje.texto('La búsqueda'))
  buscar?: string;
}

export interface ResultadoPaginado<T> {
  elementos: T[];
  total: number;
  pagina: number;
  limite: number;
  totalPaginas: number;
}
