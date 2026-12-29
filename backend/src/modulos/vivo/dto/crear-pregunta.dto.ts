import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { MAXIMO_NOMBRE_PREGUNTA, MAXIMO_TEXTO_PREGUNTA } from '../entidades/pregunta.entidad';

/**
 * Lo que envía el formulario de la sala en vivo. Los límites los repite
 * `MAXIMOS_PREGUNTA` en `core/modelos/vivo.modelo.ts` del frontend: si cambia
 * uno, cambia el otro. Los mensajes van en español porque el formulario es
 * público y los enseña tal cual.
 */
export class CrearPreguntaDto {
  @ApiProperty({ maxLength: MAXIMO_TEXTO_PREGUNTA })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Escribe tu pregunta' })
  @Length(1, MAXIMO_TEXTO_PREGUNTA, {
    message: `La pregunta debe tener entre 1 y ${MAXIMO_TEXTO_PREGUNTA} caracteres`,
  })
  texto: string;

  /** Opcional: vacío se guarda como `null` y la pregunta se enseña como «Anónimo». */
  @ApiPropertyOptional({ nullable: true, maxLength: MAXIMO_NOMBRE_PREGUNTA })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() || null : value))
  @IsOptional()
  @IsString({ message: 'El nombre debe ser texto' })
  @MaxLength(MAXIMO_NOMBRE_PREGUNTA, {
    message: `El nombre admite como mucho ${MAXIMO_NOMBRE_PREGUNTA} caracteres`,
  })
  nombre?: string | null;
}
