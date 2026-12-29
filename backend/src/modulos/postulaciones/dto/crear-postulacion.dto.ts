import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsEnum, IsInt, IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { ModalidadPostulacion } from '../entidades/postulacion.entidad';
import { LARGO_FONO, LARGO_NOMBRE_APELLIDO, MAXIMO_CORREO } from '../../../common/limites-contacto';

/**
 * Lo que envía el formulario público. No incluye el estado: toda postulación
 * nace «pendiente» (nota 2 de la Tabla RBAC v13) y eso lo decide el servidor,
 * no quien postula.
 *
 * Los límites los repiten `MINIMOS_POSTULACION` y `MAXIMOS_POSTULACION` en
 * `frontend/src/app/core/modelos/postulacion.modelo.ts`, que validan el
 * formulario antes de enviarlo: si cambia uno, cambia el otro. Los mensajes van
 * en español porque el formulario es público y los enseña tal cual.
 */
const recortar = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** Un opcional sin los espacios de los extremos; vacío se guarda como `null`. */
const recortarOpcional = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

const entre = (campo: string, minimo: number, maximo: number) =>
  `${campo} debe tener entre ${minimo} y ${maximo} caracteres`;

export class CrearPostulacionDto {
  @ApiProperty({ example: 'Ana Pérez' })
  @Transform(recortar)
  @IsString({ message: 'Escribe tu nombre y apellido' })
  @Length(LARGO_NOMBRE_APELLIDO.minimo, LARGO_NOMBRE_APELLIDO.maximo, {
    message: entre('El nombre y apellido', LARGO_NOMBRE_APELLIDO.minimo, LARGO_NOMBRE_APELLIDO.maximo),
  })
  nombreApellido: string;

  @ApiProperty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail({}, { message: 'Escribe un correo válido, como nombre@dominio.cl' })
  @MaxLength(MAXIMO_CORREO, { message: `El correo admite como mucho ${MAXIMO_CORREO} caracteres` })
  correo: string;

  @ApiPropertyOptional({ nullable: true })
  @Transform(recortarOpcional)
  @IsOptional()
  @IsString({ message: 'El teléfono debe ser texto' })
  @Length(LARGO_FONO.minimo, LARGO_FONO.maximo, {
    message: entre('El teléfono', LARGO_FONO.minimo, LARGO_FONO.maximo),
  })
  fono?: string | null;

  @ApiProperty({ description: 'Empresa, institución o «Tesista»' })
  @Transform(recortar)
  @IsString({ message: 'Escribe tu empresa, institución u organización' })
  @Length(2, 50, { message: entre('La organización', 2, 50) })
  organizacion: string;

  @ApiProperty({ enum: ModalidadPostulacion })
  @IsEnum(ModalidadPostulacion, { message: 'Elige si postulas con una exposición o con un taller' })
  modalidad: ModalidadPostulacion;

  @ApiProperty()
  @Transform(recortar)
  @IsString({ message: 'Escribe el título de tu propuesta' })
  @Length(4, 60, { message: entre('El título', 4, 60) })
  titulo: string;

  @ApiProperty({ description: 'De qué trata la propuesta' })
  @Transform(recortar)
  @IsString({ message: 'Escribe el resumen de tu propuesta' })
  @Length(50, 300, { message: entre('El resumen', 50, 300) })
  resumen: string;

  @ApiPropertyOptional({ nullable: true, description: 'Solo tiene sentido en los talleres' })
  @Transform(recortarOpcional)
  @IsOptional()
  @IsString({ message: 'Los requisitos deben ser texto' })
  @MaxLength(300, { message: 'Los requisitos admiten como mucho 300 caracteres' })
  requisitos?: string | null;

  @ApiProperty({ description: 'Edición a la que se postula' })
  @IsInt({ message: 'Indica a qué edición postulas' })
  fkWorkshop: number;
}
