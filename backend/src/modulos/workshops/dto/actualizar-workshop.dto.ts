import { ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { IsOptional } from 'class-validator';
import { CrearWorkshopDto } from './crear-workshop.dto';
import { EsBooleano } from '../../../common/validadores/booleano';
import { mensaje } from '../../../common/validadores/mensajes';

export class ActualizarWorkshopDto extends PartialType(OmitType(CrearWorkshopDto, ['slug'])) {
  /**
   * Abre o cierra las postulaciones (columna `postulaciones`). Solo aquí y no
   * en el alta: una edición nace con ellas cerradas.
   */
  @ApiPropertyOptional({ description: 'Postulaciones abiertas (true) o cerradas (false)' })
  @IsOptional() @EsBooleano(mensaje.siNo('El estado de las postulaciones'))
  postulacionesAbiertas?: boolean;

  /** Abre o cierra las inscripciones (columna `inscripciones`), como las postulaciones. */
  @ApiPropertyOptional({ description: 'Inscripciones abiertas (true) o cerradas (false)' })
  @IsOptional() @EsBooleano(mensaje.siNo('El estado de las inscripciones'))
  inscripcionesAbiertas?: boolean;

  /** El aviso de que la edición transmite en vivo (columna `en_vivo`): el halo del botón «Transmisión». */
  @ApiPropertyOptional({ description: 'Transmitiendo en vivo (true) o no (false)' })
  @IsOptional() @EsBooleano(mensaje.siNo('El aviso de transmisión en vivo'))
  enVivo?: boolean;
}
