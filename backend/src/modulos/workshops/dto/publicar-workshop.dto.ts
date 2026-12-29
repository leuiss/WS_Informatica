import { ApiProperty } from '@nestjs/swagger';
import { EsBooleano } from '../../../common/validadores/booleano';
import { mensaje } from '../../../common/validadores/mensajes';

export class PublicarWorkshopDto {
  @ApiProperty({ description: 'Pública (true) u oculta (false)' })
  @EsBooleano(mensaje.siNo('La visibilidad de la edición'))
  estado: boolean;
}
