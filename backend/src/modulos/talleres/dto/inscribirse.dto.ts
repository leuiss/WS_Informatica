import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsInt, IsOptional, IsString, Length, Max, MaxLength, Min } from 'class-validator';
import {
  GENEROS_INSCRIPCION, GeneroInscripcion, OCUPACIONES_INSCRIPCION, OcupacionInscripcion,
} from '../../workshops/entidades/inscripcion-workshop.entidad';
import { LARGO_FONO, LARGO_NOMBRE_APELLIDO, MAXIMO_CORREO } from '../../../common/limites-contacto';
import { EsBooleano } from '../../../common/validadores/booleano';

/** Quita los espacios de los extremos, que de otro modo contarían para el mínimo. */
const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/**
 * Lo que envía el formulario de inscripción a un taller: el de una edición
 * (`InscribirseWorkshopDto`, con las mismas opciones de género y ocupación),
 * más el correo y un WhatsApp opcional. La edad, de dos cifras como mucho
 * (`chk_talleres_inscrip_edad`).
 *
 * Los límites los repiten `EDAD_INSCRIPCION_TALLER` y `MAXIMOS_INSCRIPCION` en
 * `core/modelos/inscripcion.modelo.ts`, y `LARGO_FONO` en
 * `core/utilidades/contacto.ts`: si cambia uno, cambia el otro. Los mensajes
 * van en español porque el formulario los enseña tal cual.
 */
export class InscribirseDto {
  @ApiProperty({ example: 'Ana Pérez' })
  @Transform(recortar)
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

  @ApiProperty({ description: 'Si cumple con los requisitos o materiales que pide el taller' })
  @EsBooleano({ message: 'Indica si cumples con los requisitos o materiales del taller' })
  cumpleRequisitos: boolean;

  @ApiProperty({ example: 'ana@uach.cl' })
  @Transform(recortar)
  @IsEmail({}, { message: 'Escribe un correo válido, como nombre@dominio.cl' })
  @MaxLength(MAXIMO_CORREO, { message: `El correo admite como mucho ${MAXIMO_CORREO} caracteres` })
  correo: string;

  /** Opcional: vacío se guarda como `null`. */
  @ApiPropertyOptional({ nullable: true, example: '+56 9 1234 5678' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() || null : value))
  @IsOptional()
  @IsString({ message: 'El WhatsApp debe ser texto' })
  @Length(LARGO_FONO.minimo, LARGO_FONO.maximo, {
    message: `El WhatsApp debe tener entre ${LARGO_FONO.minimo} y ${LARGO_FONO.maximo} caracteres`,
  })
  fono?: string | null;
}
