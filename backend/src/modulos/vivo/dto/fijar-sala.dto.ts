import { ApiProperty } from '@nestjs/swagger';
import { EsBooleano } from '../../../common/validadores/booleano';

export class FijarSalaDto {
  @ApiProperty({ description: 'Sala en vivo abierta (true) o cerrada (false)' })
  @EsBooleano({ message: 'Indica si la sala queda abierta (true) o cerrada (false)' })
  abierta: boolean;
}
