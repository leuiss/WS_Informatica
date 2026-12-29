import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CronogramaService } from './cronograma.service';
import { CrearEventoDto } from './dto/crear-evento.dto';
import { ActualizarEventoDto } from './dto/actualizar-evento.dto';
import { Publico } from '../../common/decoradores/publico.decorador';
import { RequierePermiso } from '../../common/decoradores/roles.decorador';
import { Accion } from '../../common/enums/accion.enum';
import { UsuarioActual } from '../../common/decoradores/usuario-actual.decorador';
import type { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';

@ApiTags('Cronograma')
@Controller('cronograma')
export class CronogramaController {
  constructor(private readonly servicio: CronogramaService) {}

  @Publico()
  @Get()
  listar(
    @Query('workshopId', ParseIntPipe) workshopId: number,
    @UsuarioActual() usuario?: UsuarioAutenticado,
  ) {
    return this.servicio.listarPorWorkshop(workshopId, usuario);
  }

  @Post()
  @RequierePermiso(Accion.INSTANCIA_MODIFICAR)
  crear(@Body() datos: CrearEventoDto, @UsuarioActual() usuario: UsuarioAutenticado) {
    return this.servicio.crear(datos, usuario);
  }

  @Patch(':id')
  @RequierePermiso(Accion.INSTANCIA_MODIFICAR)
  actualizar(
    @Param('id', ParseIntPipe) id: number,
    @Body() datos: ActualizarEventoDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ) {
    return this.servicio.actualizar(id, datos, usuario);
  }

  @Delete(':id')
  @RequierePermiso(Accion.INSTANCIA_MODIFICAR)
  eliminar(@Param('id', ParseIntPipe) id: number, @UsuarioActual() usuario: UsuarioAutenticado) {
    return this.servicio.eliminar(id, usuario);
  }
}
