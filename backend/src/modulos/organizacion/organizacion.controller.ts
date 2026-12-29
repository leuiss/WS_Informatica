import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { OrganizacionService } from './organizacion.service';
import { CrearEquipoDto } from './dto/crear-equipo.dto';
import { ActualizarEquipoDto } from './dto/actualizar-equipo.dto';
import { AsignarEquipoDto } from './dto/asignar-equipo.dto';
import { CrearTareaDto } from './dto/crear-tarea.dto';
import { ActualizarTareaDto } from './dto/actualizar-tarea.dto';
import { AvanzarTareaDto } from './dto/avanzar-tarea.dto';
import { CrearHitoDto } from './dto/crear-hito.dto';
import { ActualizarHitoDto } from './dto/actualizar-hito.dto';
import { CopiarOrganizacionDto } from './dto/copiar-organizacion.dto';
import { RequierePermiso } from '../../common/decoradores/roles.decorador';
import { Accion } from '../../common/enums/accion.enum';
import { UsuarioActual } from '../../common/decoradores/usuario-actual.decorador';
import type { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';

/**
 * La organización previa de cada edición. Ninguna ruta es pública. El guard
 * cierra la ruta a quien no tiene la fila en ninguna medida; sobre qué edición
 * o qué equipo puede cada uno lo decide el servicio.
 */
@ApiTags('Organización previa')
@ApiBearerAuth()
@Controller('organizacion')
export class OrganizacionController {
  constructor(private readonly servicio: OrganizacionService) {}

  @Get('ediciones/:workshopId')
  @RequierePermiso(Accion.ORGANIZACION_VER)
  @ApiOperation({ summary: 'Tablero de la organización de una edición: sus equipos y sus tareas' })
  tablero(@Param('workshopId', ParseIntPipe) workshopId: number, @UsuarioActual() usuario: UsuarioAutenticado) {
    return this.servicio.tablero(workshopId, usuario);
  }

  // Equipos, tareas e hitos de una vez: el servicio exige las dos filas que toca.
  @Post('ediciones/:workshopId/copia')
  @RequierePermiso(Accion.ORGANIZACION_EQUIPOS)
  @ApiOperation({ summary: 'Copia en una organización vacía los equipos, las tareas y los hitos de otra edición' })
  copiar(
    @Param('workshopId', ParseIntPipe) workshopId: number,
    @Body() { desde }: CopiarOrganizacionDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ) {
    return this.servicio.copiar(workshopId, desde, usuario);
  }

  // ─── Hitos ────────────────────────────────────────────────────────────

  @Post('hitos')
  @RequierePermiso(Accion.ORGANIZACION_HITOS)
  @ApiOperation({ summary: 'Crea un hito global de la organización de una edición' })
  crearHito(@Body() datos: CrearHitoDto, @UsuarioActual() usuario: UsuarioAutenticado) {
    return this.servicio.crearHito(datos, usuario);
  }

  @Patch('hitos/:id')
  @RequierePermiso(Accion.ORGANIZACION_HITOS)
  @ApiOperation({ summary: 'Cambia el título, la descripción o la fecha de un hito' })
  actualizarHito(
    @Param('id', ParseIntPipe) id: number,
    @Body() datos: ActualizarHitoDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ) {
    return this.servicio.actualizarHito(id, datos, usuario);
  }

  @Delete('hitos/:id')
  @RequierePermiso(Accion.ORGANIZACION_HITOS)
  @ApiOperation({ summary: 'Borra un hito; sus tareas dejan de apuntar a él' })
  eliminarHito(@Param('id', ParseIntPipe) id: number, @UsuarioActual() usuario: UsuarioAutenticado) {
    return this.servicio.eliminarHito(id, usuario);
  }

  // ─── Equipos ──────────────────────────────────────────────────────────

  @Post('equipos')
  @RequierePermiso(Accion.ORGANIZACION_EQUIPOS)
  @ApiOperation({ summary: 'Crea un equipo en la organización de una edición (como mucho 8)' })
  crearEquipo(@Body() datos: CrearEquipoDto, @UsuarioActual() usuario: UsuarioAutenticado) {
    return this.servicio.crearEquipo(datos, usuario);
  }

  @Patch('equipos/:id')
  @RequierePermiso(Accion.ORGANIZACION_EQUIPOS)
  @ApiOperation({ summary: 'Cambia el nombre o la descripción de un equipo' })
  actualizarEquipo(
    @Param('id', ParseIntPipe) id: number,
    @Body() datos: ActualizarEquipoDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ) {
    return this.servicio.actualizarEquipo(id, datos, usuario);
  }

  @Delete('equipos/:id')
  @RequierePermiso(Accion.ORGANIZACION_EQUIPOS)
  @ApiOperation({ summary: 'Borra un equipo con sus tareas; sus colaboradores quedan sin equipo' })
  eliminarEquipo(@Param('id', ParseIntPipe) id: number, @UsuarioActual() usuario: UsuarioAutenticado) {
    return this.servicio.eliminarEquipo(id, usuario);
  }

  // La cuenta no se toca desde aquí más que en su equipo: el resto es de
  // «Administración de usuarios», que es del administrador.
  @Patch('colaboradores/:id')
  @RequierePermiso(Accion.ORGANIZACION_EQUIPOS)
  @ApiOperation({ summary: 'Pone a un colaborador en un equipo de su edición, o lo saca con null' })
  asignar(
    @Param('id', ParseIntPipe) id: number,
    @Body() { fkEquipo }: AsignarEquipoDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ) {
    return this.servicio.asignar(id, fkEquipo, usuario);
  }

  // ─── Tareas ───────────────────────────────────────────────────────────

  @Post('tareas')
  @RequierePermiso(Accion.ORGANIZACION_TAREAS_DEFINIR)
  @ApiOperation({ summary: 'Define una tarea de un equipo, con su plazo' })
  crearTarea(@Body() datos: CrearTareaDto, @UsuarioActual() usuario: UsuarioAutenticado) {
    return this.servicio.crearTarea(datos, usuario);
  }

  @Patch('tareas/:id')
  @RequierePermiso(Accion.ORGANIZACION_TAREAS_DEFINIR)
  @ApiOperation({ summary: 'Cambia el título, la descripción o el plazo de una tarea' })
  actualizarTarea(
    @Param('id', ParseIntPipe) id: number,
    @Body() datos: ActualizarTareaDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ) {
    return this.servicio.actualizarTarea(id, datos, usuario);
  }

  @Patch('tareas/:id/avance')
  @RequierePermiso(Accion.ORGANIZACION_TAREAS_AVANZAR)
  @ApiOperation({ summary: 'Cambia el estado o el responsable de una tarea' })
  avanzarTarea(
    @Param('id', ParseIntPipe) id: number,
    @Body() datos: AvanzarTareaDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ) {
    return this.servicio.avanzarTarea(id, datos, usuario);
  }

  @Delete('tareas/:id')
  @RequierePermiso(Accion.ORGANIZACION_TAREAS_DEFINIR)
  @ApiOperation({ summary: 'Borra una tarea' })
  eliminarTarea(@Param('id', ParseIntPipe) id: number, @UsuarioActual() usuario: UsuarioAutenticado) {
    return this.servicio.eliminarTarea(id, usuario);
  }
}
