import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsDateString, IsInt, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { LARGO_TITULO_HITO, MAXIMO_DESCRIPCION_HITO } from '../entidades/hito.entidad';
import { recortar, recortarOpcional } from './crear-equipo.dto';
import { PATRON_PLAZO } from './crear-tarea.dto';

/**
 * Un hito nuevo de la organización de una edición. Los límites los repiten
 * `MINIMOS_HITO` y `MAXIMOS_HITO` en `core/modelos/organizacion.modelo.ts`
 * del frontend: si cambia uno, cambia el otro.
 */
export class CrearHitoDto {
  @ApiProperty({ description: 'Edición a cuya organización pertenece' })
  @IsInt({ message: 'Indica la edición del hito' })
  fkWorkshop: number;

  @ApiProperty({ example: 'Lanzamiento de la difusión' })
  @Transform(recortar)
  @IsString({ message: 'Escribe el título del hito' })
  @Length(LARGO_TITULO_HITO.minimo, LARGO_TITULO_HITO.maximo, {
    message: `El título del hito debe tener entre ${LARGO_TITULO_HITO.minimo} y ${LARGO_TITULO_HITO.maximo} caracteres`,
  })
  titulo: string;

  @ApiPropertyOptional({ nullable: true })
  @Transform(recortarOpcional)
  @IsOptional()
  @IsString({ message: 'La descripción del hito debe ser texto' })
  @MaxLength(MAXIMO_DESCRIPCION_HITO, {
    message: `La descripción del hito admite como mucho ${MAXIMO_DESCRIPCION_HITO} caracteres`,
  })
  descripcion?: string | null;

  @ApiProperty({ example: '2026-10-01', description: 'Día del hito (hora de Chile)' })
  @Matches(PATRON_PLAZO, { message: 'La fecha del hito debe ser un día, como 2026-10-01' })
  @IsDateString({ strict: true }, { message: 'La fecha del hito no es un día que exista' })
  fecha: string;
}
