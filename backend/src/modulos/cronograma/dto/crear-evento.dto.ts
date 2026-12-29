import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsInt, IsOptional, IsString, Length, MaxLength, Min } from 'class-validator';
import { COLORES_EVENTO, ColorEvento } from '../entidades/evento-cronograma.entidad';
import { mensaje } from '../../../common/validadores/mensajes';

/**
 * Los mínimos de `@Length` los repite el frontend (`MINIMOS_EVENTO` en
 * `core/modelos/cronograma.modelo.ts`), que no deja guardar por debajo de
 * ellos, y los máximos (también el de la descripción, que es opcional)
 * `MAXIMOS_EVENTO`, que no deja escribir más: si cambia uno, cambia el otro.
 */
export class CrearEventoDto {
  @ApiProperty()
  @IsString(mensaje.texto('El título del evento')) @Length(2, 45, mensaje.largo('El título del evento'))
  titulo: string;

  @ApiProperty()
  @IsString(mensaje.texto('La descripción del evento')) @MaxLength(100, mensaje.maximo('La descripción del evento'))
  descripcion: string;

  @ApiProperty({ example: '15:50' })
  @IsString(mensaje.texto('La hora del evento'))
  @Length(5, 5, { message: 'La hora del evento debe escribirse como HH:MM, por ejemplo 15:50' })
  hora: string;

  @ApiPropertyOptional({ description: 'Si se omite, el evento va al final del programa' })
  @IsOptional() @IsInt(mensaje.entero('El orden del evento')) @Min(0, mensaje.minimo('El orden del evento'))
  orden?: number;

  @ApiPropertyOptional({ enum: COLORES_EVENTO, default: 'azul', description: 'Rojo destaca el evento' })
  @IsOptional() @IsIn(COLORES_EVENTO as unknown as string[], mensaje.opcion('El color del evento'))
  color?: ColorEvento;

  @ApiProperty() @IsInt(mensaje.entero('La edición'))
  fkWorkshop: number;
}
