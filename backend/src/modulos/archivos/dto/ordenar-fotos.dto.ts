import { ApiProperty } from '@nestjs/swagger';
import { ArrayNotEmpty, ArrayUnique, IsArray, IsIn, IsInt } from 'class-validator';
import { BLOQUES_GALERIA, BloqueGaleria } from '../entidades/archivo.entidad';
import { MENSAJE_BLOQUE_GALERIA } from './subir-archivo.dto';

export class OrdenarFotosDto {
  @ApiProperty({ enum: BLOQUES_GALERIA, description: 'Bloque de la galería que se ordena' })
  @IsIn(BLOQUES_GALERIA as unknown as string[], { message: MENSAJE_BLOQUE_GALERIA })
  bloque: BloqueGaleria;

  @ApiProperty({
    type: [Number],
    description: 'Todas las fotos del bloque, de la que se muestra primero a la que se muestra al final',
  })
  @IsArray({ message: 'Indica las fotos en una lista de ids' })
  @ArrayNotEmpty({ message: 'La lista de fotos está vacía' })
  @ArrayUnique({ message: 'Una foto aparece más de una vez en la lista' })
  @IsInt({ each: true, message: 'Cada id debe ser un número entero' })
  ids: number[];
}
