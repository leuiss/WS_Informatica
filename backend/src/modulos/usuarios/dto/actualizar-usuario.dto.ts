import { OmitType, PartialType } from '@nestjs/swagger';
import { CrearUsuarioDto } from './crear-usuario.dto';

/**
 * Sin el correo: es con el que la persona entra en Auth0, y cambiarlo solo
 * aquí dejaría la fila apuntando a una cuenta que ya no es la suya.
 */
export class ActualizarUsuarioDto extends PartialType(OmitType(CrearUsuarioDto, ['correo'])) {}
