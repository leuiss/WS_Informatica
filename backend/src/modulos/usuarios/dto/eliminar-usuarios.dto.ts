import { ApiProperty } from '@nestjs/swagger';
import { IsArray, IsInt } from 'class-validator';

/** Las cuentas que se borran de una vez, por su id. */
export class EliminarUsuariosDto {
  @ApiProperty({ type: [Number] })
  @IsArray({ message: 'Indica las cuentas en una lista de ids' })
  @IsInt({ each: true, message: 'Cada id debe ser un número entero' })
  ids: number[];
}
