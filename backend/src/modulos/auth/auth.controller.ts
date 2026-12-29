import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UsuarioActual, UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';
import { Publico } from '../../common/decoradores/publico.decorador';
import { SesionLocal } from './sesion-local.service';

@ApiTags('Autenticación')
@Controller('auth')
export class AuthController {
  constructor(private readonly sesionLocal: SesionLocal) {}

  /**
   * El frontend lo llama nada más iniciar sesión para saber quién entró y con
   * qué rol. El rol sale de la base de datos, no del token.
   */
  @Get('perfil')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Perfil y rol del usuario autenticado' })
  perfil(@UsuarioActual() usuario: UsuarioAutenticado) {
    return usuario;
  }

  @Get('local/cuentas')
  @Publico()
  @ApiOperation({ summary: 'Cuentas activas con las que entrar en modo local (404 fuera de él)' })
  cuentasLocales() {
    return this.sesionLocal.cuentas();
  }
}
