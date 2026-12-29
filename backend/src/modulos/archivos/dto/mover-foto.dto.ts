import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { BLOQUES_GALERIA, BloqueGaleria } from '../entidades/archivo.entidad';
import { MENSAJE_BLOQUE_GALERIA } from './subir-archivo.dto';

/** El bloque de la galería al que pasa una foto. */
export class MoverFotoDto {
  @ApiProperty({ enum: BLOQUES_GALERIA, description: 'Bloque de destino' })
  @IsIn(BLOQUES_GALERIA as unknown as string[], { message: MENSAJE_BLOQUE_GALERIA })
  bloque: BloqueGaleria;
}
