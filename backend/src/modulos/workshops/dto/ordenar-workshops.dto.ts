import { ApiProperty } from '@nestjs/swagger';
import { ArrayNotEmpty, ArrayUnique, IsArray, IsInt } from 'class-validator';

export class OrdenarWorkshopsDto {
  @ApiProperty({
    type: [Number],
    description: 'Todas las ediciones, de la que se muestra primero (la última) a la que se muestra al final (la primera)',
  })
  @IsArray({ message: 'Indica las ediciones en una lista de ids' })
  @ArrayNotEmpty({ message: 'La lista de ediciones está vacía' })
  @ArrayUnique({ message: 'Una edición aparece más de una vez en la lista' })
  @IsInt({ each: true, message: 'Cada id debe ser un número entero' })
  ids: number[];
}
