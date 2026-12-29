import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize, IsArray, IsEmail, IsInt, IsOptional, IsString, Length, Max, MaxLength, Min,
} from 'class-validator';
import { EsFechaConAnio } from '../../../common/validadores/fecha';
import { EsBooleano } from '../../../common/validadores/booleano';
import { EsRutaDeMedio } from '../../../common/validadores/medio';
import { mensaje } from '../../../common/validadores/mensajes';
import { LARGO_FONO, MAXIMO_CORREO } from '../../../common/limites-contacto';

export const MAXIMO_CUPOS = 50;

/**
 * Los `@Length` de lo que se escribe a mano los repite el frontend
 * (`MINIMOS_TALLER` y `MAXIMOS_TALLER` en `core/modelos/taller.modelo.ts`),
 * que no deja guardar por debajo ni escribir por encima, y también cuántas
 * etiquetas caben y lo que mide cada una: si cambia uno, cambia el otro.
 */
export class CrearTallerDto {
  @ApiProperty({ description: 'Nombre de quien dicta el taller, tal como se muestra' })
  @IsString(mensaje.texto('El nombre de quien dicta el taller'))
  @Length(2, 50, mensaje.largo('El nombre de quien dicta el taller'))
  nomTalleristas: string;

  @ApiProperty()
  @IsString(mensaje.texto('El título del taller')) @Length(4, 60, mensaje.largo('El título del taller'))
  titulo: string;

  @ApiProperty({ description: 'Resumen de la tarjeta del taller' })
  @IsString(mensaje.texto('La descripción del taller')) @Length(2, 300, mensaje.largo('La descripción del taller'))
  descripcion: string;

  @ApiProperty() @IsInt(mensaje.entero('La edición'))
  fkWorkshop: number;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Cuenta de tallerista asignada. Solo la fijan organizadores y administradores',
  })
  @IsOptional() @IsInt(mensaje.entero('La cuenta asignada'))
  fkTallerista?: number | null;

  @ApiPropertyOptional({ nullable: true, description: 'Sin fecha = «Por definir»' })
  @IsOptional() @EsFechaConAnio()
  fecha?: string | null;

  /** Opcional, así que sin mínimo: el frontend no puede exigirlo solo cuando se escribe. */
  @ApiPropertyOptional({ nullable: true, description: 'Sin lugar = «Por definir»' })
  @IsOptional() @IsString(mensaje.texto('El lugar')) @Length(1, 70, mensaje.largo('El lugar'))
  lugar?: string | null;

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
  imgTallerista1?: string | null;

  @ApiPropertyOptional({
    nullable: true,
    description: 'Segunda foto, si lo dictan dos personas. Solo visual: el encargado sigue siendo uno',
  })
  @EsRutaDeMedio()
  imgTallerista2?: string | null;

  @ApiProperty({ example: 12, minimum: 0, maximum: MAXIMO_CUPOS })
  @IsInt(mensaje.entero('El cupo')) @Min(0, mensaje.minimo('El cupo')) @Max(MAXIMO_CUPOS, mensaje.tope('El cupo'))
  maxCupos: number;

  @ApiPropertyOptional({ nullable: true, description: 'Párrafo libre' })
  @IsOptional() @IsString(mensaje.texto('Los requisitos')) @MaxLength(300, mensaje.maximo('Los requisitos'))
  requisitos?: string | null;

  @ApiPropertyOptional({ default: true, description: 'Inscripciones abiertas' })
  @IsOptional() @EsBooleano(mensaje.siNo('El estado de las inscripciones del taller'))
  estado?: boolean;
}
