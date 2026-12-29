import { PartialType } from '@nestjs/swagger';
import { CrearExposicionDto } from './crear-exposicion.dto';

export class ActualizarExposicionDto extends PartialType(CrearExposicionDto) {}
