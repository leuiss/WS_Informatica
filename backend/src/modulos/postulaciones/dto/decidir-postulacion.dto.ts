import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { EstadoPostulacion } from '../entidades/postulacion.entidad';
import { mensaje } from '../../../common/validadores/mensajes';

/** Los dos estados a los que lleva la revisión. */
const DECISIONES = [EstadoPostulacion.ACEPTADA, EstadoPostulacion.RECHAZADA] as const;

/**
 * «Aceptar o Rechazar»: no se admite devolverla a «pendiente», que es el
 * estado con el que nace y al que no se vuelve.
 */
export class DecidirPostulacionDto {
  @ApiProperty({ enum: DECISIONES })
  @IsIn(DECISIONES as unknown as string[], mensaje.opcion('La decisión'))
  estado: (typeof DECISIONES)[number];
}
