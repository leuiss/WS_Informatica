import { OmitType, PartialType } from '@nestjs/swagger';
import { CrearTareaDto } from './crear-tarea.dto';

// Sin `fkEquipo`: una tarea no se mueve de un equipo a otro.
export class ActualizarTareaDto extends PartialType(OmitType(CrearTareaDto, ['fkEquipo'])) {}
