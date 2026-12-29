import { PartialType } from '@nestjs/swagger';
import { CrearTallerDto } from './crear-taller.dto';

export class ActualizarTallerDto extends PartialType(CrearTallerDto) {}
