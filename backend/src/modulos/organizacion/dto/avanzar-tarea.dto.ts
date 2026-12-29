import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, ValidateIf } from 'class-validator';
import { ESTADOS_TAREA, EstadoTarea } from '../entidades/tarea.entidad';

/**
 * El avance de una tarea: su estado y quién se hace cargo. Al menos uno de los
 * dos; lo comprueba el servicio.
 */
export class AvanzarTareaDto {
  @ApiPropertyOptional({ enum: ESTADOS_TAREA })
  // Opcional, pero no nulo: una tarea siempre tiene estado.
  @ValidateIf((_, valor) => valor !== undefined)
  @IsIn(ESTADOS_TAREA as unknown as string[], {
    message: 'El estado de una tarea es «pendiente», «en-curso» o «completada»',
  })
  estado?: EstadoTarea;

  @ApiPropertyOptional({ nullable: true, description: 'Colaborador del equipo que se hace cargo; `null` la deja sin responsable' })
  @IsOptional()
  @IsInt({ message: 'Indica el responsable, o null para dejar la tarea sin él' })
  fkResponsable?: number | null;
}
