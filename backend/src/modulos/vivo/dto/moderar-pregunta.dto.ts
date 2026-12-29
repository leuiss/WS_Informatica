import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { ESTADOS_PREGUNTA, EstadoPregunta } from '../entidades/pregunta.entidad';

/** Lo que decide quien modera: mostrarla, ocultarla o marcarla como respondida. */
export class ModerarPreguntaDto {
  @ApiProperty({ enum: ESTADOS_PREGUNTA })
  @IsIn(ESTADOS_PREGUNTA as unknown as string[], {
    message: 'El estado de una pregunta es «visible», «oculta» o «respondida»',
  })
  estado: EstadoPregunta;
}
