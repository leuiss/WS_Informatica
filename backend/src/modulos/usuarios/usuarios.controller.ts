import {
  Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UsuariosService } from './usuarios.service';
import { CrearUsuarioDto } from './dto/crear-usuario.dto';
import { ActualizarUsuarioDto } from './dto/actualizar-usuario.dto';
import { EliminarUsuariosDto } from './dto/eliminar-usuarios.dto';
import { PaginacionDto } from '../../common/dto/paginacion.dto';
import { RequierePermiso } from '../../common/decoradores/roles.decorador';
import { Accion } from '../../common/enums/accion.enum';
import { UsuarioActual } from '../../common/decoradores/usuario-actual.decorador';
import type { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';

@ApiTags('Usuarios')
@ApiBearerAuth()
@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly servicio: UsuariosService) {}

  @Get()
  @RequierePermiso(Accion.USUARIOS_VER)
  @ApiOperation({ summary: 'Listado paginado de usuarios' })
  listar(@Query() consulta: PaginacionDto) {
    return this.servicio.listar(consulta);
  }

  @Get(':id')
  @RequierePermiso(Accion.USUARIOS_VER)
  obtener(@Param('id', ParseIntPipe) id: number) {
    return this.servicio.obtener(id);
  }

  @Post()
  @RequierePermiso(Accion.USUARIOS_CREAR)
  @ApiOperation({ summary: 'Crea un nuevo usuario' })
  crear(@Body() datos: CrearUsuarioDto) {
    return this.servicio.crear(datos);
  }

  // Dos filas de la tabla viajan por aquí: «Modificar rol o información» y
  // «Activar o Desactivar un usuario». El servicio exige la de cada campo, y
  // con quien hace la petición comprueba que nadie se quite el acceso a sí mismo.
  @Patch(':id')
  @RequierePermiso(Accion.USUARIOS_MODIFICAR, Accion.USUARIOS_ACTIVAR)
  actualizar(
    @Param('id', ParseIntPipe) id: number,
    @Body() datos: ActualizarUsuarioDto,
    @UsuarioActual() solicitante: UsuarioAutenticado,
  ) {
    return this.servicio.actualizar(id, datos, solicitante);
  }

  // Tampoco se borra a sí mismo: lo comprueba el servicio con quien pregunta.
  @Delete()
  @RequierePermiso(Accion.USUARIOS_CREAR)
  @ApiOperation({ summary: 'Elimina uno o varios usuarios (nunca la propia cuenta)' })
  eliminar(@Body() { ids }: EliminarUsuariosDto, @UsuarioActual() solicitante: UsuarioAutenticado) {
    return this.servicio.eliminar(ids, solicitante);
  }
}
