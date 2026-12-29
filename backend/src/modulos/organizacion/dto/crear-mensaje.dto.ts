import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, Length } from 'class-validator';
import { MAXIMO_TEXTO_MENSAJE } from '../entidades/mensaje.entidad';
import { recortar } from './crear-equipo.dto';

/** Un mensaje nuevo: en la conversación global de la edición, o en la de un equipo suyo. */
export class CrearMensajeDto {
  @ApiProperty({ maxLength: MAXIMO_TEXTO_MENSAJE })
  @Transform(recortar)
  @IsString({ message: 'Escribe el mensaje' })
  @Length(1, MAXIMO_TEXTO_MENSAJE, {
    message: `El mensaje debe tener entre 1 y ${MAXIMO_TEXTO_MENSAJE} caracteres`,
  })
  texto: string;

  @ApiPropertyOptional({ nullable: true, description: 'Equipo de la conversación; sin él, la global' })
  @IsOptional()
  @IsInt({ message: 'Indica el equipo de la conversación, o nada para la global' })
  fkEquipo?: number | null;
}
