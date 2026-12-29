import { OmitType, PartialType } from '@nestjs/swagger';
import { CrearEquipoDto } from './crear-equipo.dto';

// Sin `fkWorkshop`: un equipo no se mueve de una edición a otra.
export class ActualizarEquipoDto extends PartialType(OmitType(CrearEquipoDto, ['fkWorkshop'])) {}
