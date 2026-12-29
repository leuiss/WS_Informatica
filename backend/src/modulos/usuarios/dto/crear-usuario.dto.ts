import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail, IsEnum, IsInt, IsOptional, IsString, Length, MaxLength, Min,
} from 'class-validator';
import { Rol } from '../../../common/enums/rol.enum';
import { EsBooleano } from '../../../common/validadores/booleano';
import { mensaje } from '../../../common/validadores/mensajes';
import { LARGO_FONO, LARGO_NOMBRE_APELLIDO, MAXIMO_CORREO } from '../../../common/limites-contacto';

export class CrearUsuarioDto {
  @ApiProperty({ example: 'Luis Ignacio Olivares Muñoz' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString(mensaje.texto('El nombre y apellido'))
  @Length(LARGO_NOMBRE_APELLIDO.minimo, LARGO_NOMBRE_APELLIDO.maximo, mensaje.largo('El nombre y apellido'))
  nombreApellido: string;

  @ApiProperty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail({}, mensaje.correo('El correo')) @MaxLength(MAXIMO_CORREO, mensaje.maximo('El correo'))
  correo: string;

  /**
   * `null` lo borra. Los límites los repite `MINIMOS_USUARIO` / `MAXIMOS_USUARIO`
   * en `core/modelos/usuario.modelo.ts` del frontend, como los del nombre.
   */
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsString(mensaje.texto('El teléfono'))
  @Length(LARGO_FONO.minimo, LARGO_FONO.maximo, mensaje.largo('El teléfono'))
  fono?: string | null;

  // Obligatorio: sin rol por defecto no se concede ninguno por descuido.
  @ApiProperty({ enum: Rol }) @IsEnum(Rol, mensaje.opcionDeEnum('El rol'))
  rol: Rol;

  @ApiPropertyOptional({ default: true, description: 'Cuenta activa' })
  @IsOptional() @EsBooleano(mensaje.siNo('El estado de la cuenta'))
  estado?: boolean;

  /**
   * Edición a la que queda vinculada la persona; `null` la desvincula.
   *
   * Es lo que delimita al organizador en la Tabla RBAC v13: sin edición
   * vinculada no puede modificar ninguna. A un tallerista o un expositor solo
   * se le asignan talleres o exposiciones de la suya. En el administrador se
   * ignora y queda nula (`chk_usuarios_edicion_sin_admin`).
   */
  @ApiPropertyOptional({ nullable: true, description: 'Edición vinculada (no aplica al administrador)' })
  @IsOptional() @IsInt(mensaje.entero('La edición vinculada')) @Min(1, mensaje.minimo('La edición vinculada'))
  fkWorkshop?: number | null;
}
