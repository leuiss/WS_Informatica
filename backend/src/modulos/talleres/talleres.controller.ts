import {
  Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { TalleresService } from './talleres.service';
import { CrearTallerDto } from './dto/crear-taller.dto';
import { ActualizarTallerDto } from './dto/actualizar-taller.dto';
import { InscribirseDto } from './dto/inscribirse.dto';
import { Publico } from '../../common/decoradores/publico.decorador';
import { RequierePermiso } from '../../common/decoradores/roles.decorador';
import { FormularioPublico } from '../../common/decoradores/limites.decorador';
import { LIMITES_PETICIONES } from '../../common/limites-peticiones';
import { Accion } from '../../common/enums/accion.enum';
import { UsuarioActual } from '../../common/decoradores/usuario-actual.decorador';
import type { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';

@ApiTags('Talleres')
@Controller('talleres')
export class TalleresController {
  constructor(private readonly servicio: TalleresService) {}

  @Publico()
  @Get()
  @ApiOperation({ summary: 'Talleres de una edición' })
  listar(
    @Query('workshopId', ParseIntPipe) workshopId: number,
    @UsuarioActual() usuario?: UsuarioAutenticado,
  ) {
    return this.servicio.listarPorWorkshop(workshopId, usuario);
  }

  @Delete('inscripciones/:id')
  @RequierePermiso(Accion.TALLERISTA_INSCRIPCIONES_ELIMINAR)
  @ApiOperation({ summary: 'Elimina una inscripción a un taller (solo el administrador)' })
  eliminarInscripcion(@Param('id', ParseIntPipe) id: number) {
    return this.servicio.eliminarInscripcion(id);
  }

  @Get('mios')
  @ApiOperation({ summary: 'Los talleres asignados a quien pregunta, de todas sus ediciones' })
  propios(@UsuarioActual() usuario: UsuarioAutenticado) {
    return this.servicio.listarPropios(usuario);
  }

  @Publico()
  @Get(':id')
  obtener(@Param('id', ParseIntPipe) id: number, @UsuarioActual() usuario?: UsuarioAutenticado) {
    return this.servicio.obtener(id, usuario);
  }

  @Post()
  @RequierePermiso(Accion.INSTANCIA_MODIFICAR)
  @ApiOperation({ summary: 'Crea un taller (organizadores); la cuenta asignada es opcional' })
  crear(@Body() datos: CrearTallerDto, @UsuarioActual() usuario: UsuarioAutenticado) {
    return this.servicio.crear(datos, usuario);
  }

  @Patch(':id')
  @RequierePermiso(Accion.INSTANCIA_MODIFICAR, Accion.TALLERISTA_MODIFICAR)
  @ApiOperation({ summary: 'Modifica un taller (organizadores, o la persona asignada)' })
  actualizar(
    @Param('id', ParseIntPipe) id: number,
    @Body() datos: ActualizarTallerDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ) {
    return this.servicio.actualizar(id, datos, usuario);
  }

  // «Ver inscripciones al taller»: el guard deja pasar a quien tiene la fila en
  // alguna medida, y el servicio comprueba que el taller sea de su alcance.
  @Get(':id/inscripciones')
  @RequierePermiso(Accion.TALLERISTA_INSCRIPCIONES)
  @ApiOperation({ summary: 'Quién se inscribió en el taller (la persona asignada, el organizador de su edición)' })
  inscripciones(@Param('id', ParseIntPipe) id: number, @UsuarioActual() usuario: UsuarioAutenticado) {
    return this.servicio.inscripciones(id, usuario);
  }

  // Pública: para inscribirse basta el formulario, no hace falta cuenta.
  @Publico()
  @Post(':id/inscripcion')
  @FormularioPublico(LIMITES_PETICIONES.inscripcion)
  @ApiOperation({ summary: 'Inscribe a alguien en el taller' })
  inscribir(
    @Param('id', ParseIntPipe) id: number,
    @Body() datos: InscribirseDto,
    @UsuarioActual() usuario?: UsuarioAutenticado,
  ) {
    return this.servicio.inscribir(id, datos, usuario);
  }

  @Delete(':id')
  @RequierePermiso(Accion.INSTANCIA_MODIFICAR)
  @ApiOperation({ summary: 'Borra un taller (organizadores)' })
  eliminar(@Param('id', ParseIntPipe) id: number, @UsuarioActual() usuario: UsuarioAutenticado) {
    return this.servicio.eliminar(id, usuario);
  }
}
