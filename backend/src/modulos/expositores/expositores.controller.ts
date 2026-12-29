import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ExpositoresService } from './expositores.service';
import { CrearExposicionDto } from './dto/crear-exposicion.dto';
import { ActualizarExposicionDto } from './dto/actualizar-exposicion.dto';
import { Publico } from '../../common/decoradores/publico.decorador';
import { RequierePermiso } from '../../common/decoradores/roles.decorador';
import { Accion } from '../../common/enums/accion.enum';
import { UsuarioActual } from '../../common/decoradores/usuario-actual.decorador';
import type { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';

@ApiTags('Exposiciones')
@Controller('exposiciones')
export class ExpositoresController {
  constructor(private readonly servicio: ExpositoresService) {}

  @Publico()
  @Get()
  @ApiOperation({ summary: 'Exposiciones de una edición' })
  listar(
    @Query('workshopId', ParseIntPipe) workshopId: number,
    @UsuarioActual() usuario?: UsuarioAutenticado,
  ) {
    return this.servicio.listarPorWorkshop(workshopId, usuario);
  }

  @Get('mias')
  @ApiOperation({ summary: 'Las exposiciones asignadas a quien pregunta, de todas sus ediciones' })
  propias(@UsuarioActual() usuario: UsuarioAutenticado) {
    return this.servicio.listarPropias(usuario);
  }

  @Publico()
  @Get(':id')
  obtener(@Param('id', ParseIntPipe) id: number, @UsuarioActual() usuario?: UsuarioAutenticado) {
    return this.servicio.obtener(id, usuario);
  }

  @Post()
  @RequierePermiso(Accion.INSTANCIA_MODIFICAR)
  @ApiOperation({ summary: 'Crea una exposición (organizadores); la cuenta asignada es opcional' })
  crear(@Body() datos: CrearExposicionDto, @UsuarioActual() usuario: UsuarioAutenticado) {
    return this.servicio.crear(datos, usuario);
  }

  @Patch(':id')
  @RequierePermiso(Accion.INSTANCIA_MODIFICAR, Accion.EXPOSITOR_MODIFICAR)
  @ApiOperation({ summary: 'Modifica una exposición (organizadores, o la persona asignada)' })
  actualizar(
    @Param('id', ParseIntPipe) id: number,
    @Body() datos: ActualizarExposicionDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ) {
    return this.servicio.actualizar(id, datos, usuario);
  }

  @Delete(':id')
  @RequierePermiso(Accion.INSTANCIA_MODIFICAR)
  @ApiOperation({ summary: 'Borra una exposición (organizadores)' })
  eliminar(@Param('id', ParseIntPipe) id: number, @UsuarioActual() usuario: UsuarioAutenticado) {
    return this.servicio.eliminar(id, usuario);
  }
}
