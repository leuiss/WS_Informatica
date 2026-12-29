import { ApiProperty } from '@nestjs/swagger';
import { IsInt } from 'class-validator';

/** De qué edición se copian los equipos, sus tareas y los hitos. */
export class CopiarOrganizacionDto {
  @ApiProperty({ description: 'Edición de la que se copia la organización' })
  @IsInt({ message: 'Indica la edición de la que se copia' })
  desde: number;
}
