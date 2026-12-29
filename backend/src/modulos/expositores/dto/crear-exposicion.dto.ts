import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize, IsArray, IsEmail, IsInt, IsOptional, IsString, Length, MaxLength,
} from 'class-validator';
import { EsRutaDeMedio } from '../../../common/validadores/medio';
import { mensaje } from '../../../common/validadores/mensajes';
import { LARGO_FONO, MAXIMO_CORREO } from '../../../common/limites-contacto';

/**
 * Los `@Length` de lo que se escribe a mano los repite el frontend
 * (`MINIMOS_EXPOSICION` y `MAXIMOS_EXPOSICION` en
 * `core/modelos/exposicion.modelo.ts`), que no deja guardar por debajo ni
 * escribir por encima: si cambia uno, cambia el otro.
 */
export class CrearExposicionDto {
  @ApiProperty({ description: 'Nombre de quien expone, tal como se muestra' })
  @IsString(mensaje.texto('El nombre de quien expone')) @Length(2, 50, mensaje.largo('El nombre de quien expone'))
  nomExpositores: string;

  @ApiProperty()
  @IsString(mensaje.texto('El título de la exposición')) @Length(4, 45, mensaje.largo('El título de la exposición'))
  titulo: string;

  @ApiProperty({ description: 'Empresa, institución o «Tesista», mostrada en la tarjeta' })
  @IsString(mensaje.texto('La organización')) @Length(2, 50, mensaje.largo('La organización'))
  organizacion: string;

  @ApiProperty({ description: 'El «pequeño contexto» de la tarjeta del expositor' })
  @IsString(mensaje.texto('La descripción de la exposición'))
  @Length(2, 100, mensaje.largo('La descripción de la exposición'))
  descripcion: string;

  @ApiProperty() @IsInt(mensaje.entero('La edición'))
  fkWorkshop: number;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Cuenta de expositor asignada. Solo la fijan organizadores y administradores',
  })
  @IsOptional() @IsInt(mensaje.entero('La cuenta asignada'))
  fkExpositor?: number | null;

  @ApiPropertyOptional({ type: [String], maxItems: 5, description: 'Hasta 5 temas de 25 caracteres' })
  @IsOptional() @IsArray(mensaje.lista('Las etiquetas')) @ArrayMaxSize(5, mensaje.maximoDeElementos('Las etiquetas'))
  @IsString(mensaje.texto('Cada etiqueta', { each: true }))
  @MaxLength(25, mensaje.maximo('Cada etiqueta', { each: true }))
  etiquetas?: string[];

  @ApiPropertyOptional({ nullable: true, description: 'Contacto público' })
  @IsOptional() @IsEmail({}, mensaje.correo('El correo de contacto'))
  @MaxLength(MAXIMO_CORREO, mensaje.maximo('El correo de contacto'))
  correo?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional() @IsString(mensaje.texto('El teléfono de contacto'))
  @Length(LARGO_FONO.minimo, LARGO_FONO.maximo, mensaje.largo('El teléfono de contacto'))
  fono?: string | null;

  @ApiPropertyOptional({ nullable: true, description: 'Ruta de la foto (`/medios/…`)' })
  @EsRutaDeMedio()
  imgExpositor1?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Segunda foto, si la dan dos personas. Solo visual: el encargado sigue siendo uno',
  })
  @EsRutaDeMedio()
  imgExpositor2?: string | null;
}
