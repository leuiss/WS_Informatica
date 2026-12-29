import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional } from 'class-validator';
import { EsBooleano } from '../../../common/validadores/booleano';
import { mensaje } from '../../../common/validadores/mensajes';
import { BLOQUES_GALERIA, BloqueGaleria } from '../entidades/archivo.entidad';

export const MENSAJE_BLOQUE_GALERIA = 'Indica el bloque de la galería: «evento» (evento principal) o «talleres»';

/** A qué pertenece el archivo: una, y solo una, de las tres claves. */
export class SubirArchivoDto {
  @ApiPropertyOptional({ description: 'Edición a la que pertenece (repositorio o galería)' })
  @IsOptional() @IsInt(mensaje.entero('La edición'))
  fkWorkshop?: number;

  @ApiPropertyOptional({ description: 'Taller al que se adjunta' })
  @IsOptional() @IsInt(mensaje.entero('El taller'))
  fkTaller?: number;

  @ApiPropertyOptional({ description: 'Exposición a la que se adjunta' })
  @IsOptional() @IsInt(mensaje.entero('La exposición'))
  fkExposicion?: number;

  /**
   * Foto de la galería de la edición, en vez de pieza de su repositorio. Llega
   * en un `multipart/form-data`, como texto: `EsBooleano` lo traduce.
   */
  @ApiPropertyOptional({ description: 'Marca el archivo como foto de la galería de la edición' })
  @IsOptional() @EsBooleano(mensaje.siNo('La marca de foto de la galería'))
  enGaleria?: boolean;

  /** Bloque de la galería al que va la foto. Obligatorio con `enGaleria`, y solo con él. */
  @ApiPropertyOptional({ enum: BLOQUES_GALERIA, description: 'Bloque de la galería: evento principal o talleres' })
  @IsOptional() @IsIn(BLOQUES_GALERIA as unknown as string[], { message: MENSAJE_BLOQUE_GALERIA })
  bloqueGaleria?: BloqueGaleria;
}
