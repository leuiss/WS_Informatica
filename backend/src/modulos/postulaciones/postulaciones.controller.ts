import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PostulacionesService } from './postulaciones.service';
import { CrearPostulacionDto } from './dto/crear-postulacion.dto';
import { DecidirPostulacionDto } from './dto/decidir-postulacion.dto';
import { Publico } from '../../common/decoradores/publico.decorador';
import { RequierePermiso } from '../../common/decoradores/roles.decorador';
import { FormularioPublico } from '../../common/decoradores/limites.decorador';
import { LIMITES_PETICIONES } from '../../common/limites-peticiones';
import { Accion } from '../../common/enums/accion.enum';
import { UsuarioActual } from '../../common/decoradores/usuario-actual.decorador';
import type { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';

@ApiTags('Postulaciones')
@Controller('postulaciones')
export class PostulacionesController {
  constructor(private readonly servicio: PostulacionesService) {}

  // «Postular a un workshop» es «Sí» en todas las columnas de la tabla,
  // visitante incluido: la ruta es pública. Una edición privada con las
  // postulaciones abiertas también las recibe.
  @Publico()
  @Post()
  @FormularioPublico(LIMITES_PETICIONES.postulacion)
  @ApiOperation({ summary: 'Envía una propuesta desde el formulario público' })
  crear(@Body() datos: CrearPostulacionDto, @UsuarioActual() usuario?: UsuarioAutenticado) {
    return this.servicio.crear(datos, usuario);
  }

  @Publico()
  @Get('convocatoria')
  @ApiOperation({ summary: 'La última edición (orden_visual) y si recibe postulaciones' })
  convocatoria(@UsuarioActual() usuario?: UsuarioAutenticado) {
    return this.servicio.convocatoria(usuario);
  }

  // «Ver todas las postulaciones ingresadas»: el organizador las ve todas, no
  // solo las de su edición; decidir sí se limita a la suya.
  @Get()
  @ApiBearerAuth()
  @RequierePermiso(Accion.POSTULACIONES_VER)
  @ApiOperation({ summary: 'Todas las postulaciones, opcionalmente de una edición' })
  listar(@Query('workshopId') workshopId?: string) {
    return this.servicio.listar(workshopId ? Number(workshopId) : undefined);
  }

  @Delete(':id')
  @ApiBearerAuth()
  @RequierePermiso(Accion.POSTULACIONES_ELIMINAR)
  @ApiOperation({ summary: 'Elimina una postulación (solo el administrador)' })
  eliminar(@Param('id', ParseIntPipe) id: number) {
    return this.servicio.eliminar(id);
  }

  // El alcance —«sólo de su workshop vinculado»— lo comprueba el servicio, que
  // es quien sabe a qué edición pertenece la postulación.
  @Patch(':id/estado')
  @ApiBearerAuth()
  @RequierePermiso(Accion.POSTULACIONES_GESTIONAR)
  @ApiOperation({ summary: 'Acepta o rechaza una postulación' })
  decidir(
    @Param('id', ParseIntPipe) id: number,
    @Body() datos: DecidirPostulacionDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ) {
    return this.servicio.decidir(id, datos.estado, usuario);
  }
}
