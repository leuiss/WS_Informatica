import { OmitType, PartialType } from '@nestjs/swagger';
import { CrearEventoDto } from './crear-evento.dto';

// Sin `fkWorkshop`: un evento no se mueve de una edición a otra.
export class ActualizarEventoDto extends PartialType(OmitType(CrearEventoDto, ['fkWorkshop'])) {}
