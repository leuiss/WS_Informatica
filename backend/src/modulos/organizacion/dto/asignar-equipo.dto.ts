import { ApiProperty } from '@nestjs/swagger';
import { IsInt, ValidateIf } from 'class-validator';

/** El equipo de un colaborador: uno de la organización de su edición, o `null` para dejarlo sin equipo. */
export class AsignarEquipoDto {
  @ApiProperty({ nullable: true, description: 'Equipo de la organización de su edición; `null` lo saca del suyo' })
  // Obligatorio: sin él no se sabe si se quiere asignar o quitar.
  @ValidateIf((_, valor) => valor !== null)
  @IsInt({ message: 'Indica el equipo, o null para dejar a la persona sin equipo' })
  fkEquipo: number | null;
}
