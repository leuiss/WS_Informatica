import { OmitType, PartialType } from '@nestjs/swagger';
import { CrearHitoDto } from './crear-hito.dto';

// Sin `fkWorkshop`: un hito no se mueve de una edición a otra.
export class ActualizarHitoDto extends PartialType(OmitType(CrearHitoDto, ['fkWorkshop'])) {}
