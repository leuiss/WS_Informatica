import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsDateString, IsInt, IsOptional, IsString, Length, Matches, MaxLength } from 'class-validator';
import { LARGO_TITULO_TAREA, MAXIMO_DESCRIPCION_TAREA } from '../entidades/tarea.entidad';
import { recortar, recortarOpcional } from './crear-equipo.dto';

/** Un día, «2026-10-15», con un año de cuatro cifras como el resto de las fechas de la plataforma. */
export const PATRON_PLAZO = /^[1-9]\d{3}-\d{2}-\d{2}$/;

/**
 * Una tarea nueva de un equipo: lo que la define. Su estado y su responsable
 * no van aquí, sino en el avance (`AvanzarTareaDto`), que es de otra fila de
 * la tabla. Los límites los repiten `MINIMOS_TAREA` y `MAXIMOS_TAREA` en
 * `core/modelos/organizacion.modelo.ts` del frontend: si cambia uno, cambia el otro.
 */
export class CrearTareaDto {
  @ApiProperty({ description: 'Equipo al que pertenece' })
  @IsInt({ message: 'Indica el equipo de la tarea' })
  fkEquipo: number;

  @ApiProperty({ example: 'Diseñar el afiche' })
  @Transform(recortar)
  @IsString({ message: 'Escribe el título de la tarea' })
  @Length(LARGO_TITULO_TAREA.minimo, LARGO_TITULO_TAREA.maximo, {
    message: `El título de la tarea debe tener entre ${LARGO_TITULO_TAREA.minimo} y ${LARGO_TITULO_TAREA.maximo} caracteres`,
  })
  titulo: string;

  @ApiPropertyOptional({ nullable: true })
  @Transform(recortarOpcional)
  @IsOptional()
  @IsString({ message: 'La descripción de la tarea debe ser texto' })
  @MaxLength(MAXIMO_DESCRIPCION_TAREA, {
    message: `La descripción de la tarea admite como mucho ${MAXIMO_DESCRIPCION_TAREA} caracteres`,
  })
  descripcion?: string | null;

  @ApiProperty({ example: '2026-10-15', description: 'Día en que tiene que estar completada (hora de Chile)' })
  @Matches(PATRON_PLAZO, { message: 'El plazo debe ser un día, como 2026-10-15' })
  @IsDateString({ strict: true }, { message: 'El plazo no es un día que exista' })
  plazo: string;

  @ApiPropertyOptional({ nullable: true, description: 'Hito global de la edición al que contribuye' })
  @IsOptional()
  @IsInt({ message: 'Indica el hito, o null para que la tarea no apunte a ninguno' })
  fkHito?: number | null;
}
