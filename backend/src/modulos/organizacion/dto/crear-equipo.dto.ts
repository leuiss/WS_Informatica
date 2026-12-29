import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { LARGO_NOMBRE_EQUIPO, MAXIMO_DESCRIPCION_EQUIPO } from '../entidades/equipo.entidad';

/** Sin los espacios de los extremos, que de otro modo contarían para el mínimo. */
export const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** Un opcional sin los espacios de los extremos; vacío se guarda como `null`. */
export const recortarOpcional = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

/**
 * Un equipo nuevo en la organización de una edición. Los límites los repiten
 * `MINIMOS_EQUIPO` y `MAXIMOS_EQUIPO` en `core/modelos/organizacion.modelo.ts`
 * del frontend: si cambia uno, cambia el otro.
 */
export class CrearEquipoDto {
  @ApiProperty({ description: 'Edición a cuya organización pertenece' })
  @IsInt({ message: 'Indica la edición del equipo' })
  fkWorkshop: number;

  @ApiProperty({ example: 'Difusión' })
  @Transform(recortar)
  @IsString({ message: 'Escribe el nombre del equipo' })
  @Length(LARGO_NOMBRE_EQUIPO.minimo, LARGO_NOMBRE_EQUIPO.maximo, {
    message: `El nombre del equipo debe tener entre ${LARGO_NOMBRE_EQUIPO.minimo} y ${LARGO_NOMBRE_EQUIPO.maximo} caracteres`,
  })
  nombre: string;

  @ApiPropertyOptional({ nullable: true, description: 'De qué se encarga el equipo' })
  @Transform(recortarOpcional)
  @IsOptional()
  @IsString({ message: 'La descripción del equipo debe ser texto' })
  @MaxLength(MAXIMO_DESCRIPCION_EQUIPO, {
    message: `La descripción del equipo admite como mucho ${MAXIMO_DESCRIPCION_EQUIPO} caracteres`,
  })
  descripcion?: string | null;
}
