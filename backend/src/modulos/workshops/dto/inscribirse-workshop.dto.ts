import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsString, Length, Max, Min } from 'class-validator';
import {
  GENEROS_INSCRIPCION, GeneroInscripcion, OCUPACIONES_INSCRIPCION, OcupacionInscripcion,
} from '../entidades/inscripcion-workshop.entidad';
import { LARGO_NOMBRE_APELLIDO } from '../../../common/limites-contacto';

/**
 * Lo que envía el formulario de inscripción a una edición. La edición va en la
 * ruta y la fecha la pone la base de datos.
 *
 * Los límites los repiten `MINIMOS_INSCRIPCION`, `MAXIMOS_INSCRIPCION` y
 * `EDAD_INSCRIPCION` en `core/modelos/inscripcion.modelo.ts` del frontend: si
 * cambia uno, cambia el otro. Los mensajes van en español porque el formulario
 * los enseña tal cual.
 */
export class InscribirseWorkshopDto {
  // Sin los espacios de los extremos, que de otro modo contarían para el mínimo.
  @ApiProperty({ example: 'Ana Pérez' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'Escribe tu nombre y apellido' })
  @Length(LARGO_NOMBRE_APELLIDO.minimo, LARGO_NOMBRE_APELLIDO.maximo, {
    message: `El nombre y apellido debe tener entre ${LARGO_NOMBRE_APELLIDO.minimo} y ${LARGO_NOMBRE_APELLIDO.maximo} caracteres`,
  })
  nombreApellido: string;

  @ApiProperty({ enum: GENEROS_INSCRIPCION })
  @IsIn(GENEROS_INSCRIPCION as unknown as string[], { message: 'Elige un género de la lista' })
  genero: GeneroInscripcion;

  @ApiProperty({ example: 21 })
  @IsInt({ message: 'La edad debe ser un número entero' })
  @Min(1, { message: 'La edad mínima es 1' })
  @Max(99, { message: 'La edad máxima es 99' })
  edad: number;

  @ApiProperty({ enum: OCUPACIONES_INSCRIPCION, description: '«Soy:» estudiante de media, estudiante universitario, profesional u otro' })
  @IsIn(OCUPACIONES_INSCRIPCION as unknown as string[], {
    message: 'Elige tu ocupación de la lista',
  })
  ocupacion: OcupacionInscripcion;
}
