import {
  Body, Controller, Delete, Get, Header, Param, ParseIntPipe, Post, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { ConversacionesService } from './conversaciones.service';
import { CrearMensajeDto } from './dto/crear-mensaje.dto';
import { RequierePermiso } from '../../common/decoradores/roles.decorador';
import { LimitarPeticiones } from '../../common/decoradores/limites.decorador';
import { LIMITES_PETICIONES } from '../../common/limites-peticiones';
import { Accion } from '../../common/enums/accion.enum';
import { UsuarioActual } from '../../common/decoradores/usuario-actual.decorador';
import type { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';

/**
 * Las conversaciones de la organización previa. El guard deja pasar a quien
 * es de alguna organización («Ver el tablero»); qué conversación puede leer,
 * en cuál escribir y qué mensajes borrar lo decide el servicio.
 */
@ApiTags('Organización previa')
@ApiBearerAuth()
@Controller('organizacion')
export class ConversacionesController {
  constructor(private readonly servicio: ConversacionesService) {}

  // La pantalla la pide cada pocos segundos mientras está a la vista: nada en caché.
  @Get('ediciones/:workshopId/mensajes')
  @RequierePermiso(Accion.ORGANIZACION_VER)
  @Header('Cache-Control', 'no-store')
  @ApiQuery({ name: 'equipo', required: false, description: 'Equipo de la conversación; sin él, la global' })
  @ApiOperation({ summary: 'Los últimos mensajes de la conversación global o de la de un equipo' })
  listar(
    @Param('workshopId', ParseIntPipe) workshopId: number,
    @Query('equipo', new ParseIntPipe({ optional: true })) equipo: number | undefined,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ) {
    return this.servicio.listar(workshopId, equipo ?? null, usuario);
  }

  @Post('ediciones/:workshopId/mensajes')
  @RequierePermiso(Accion.ORGANIZACION_VER)
  @LimitarPeticiones(LIMITES_PETICIONES.mensajes)
  @ApiOperation({ summary: 'Escribe en la conversación global o en la de un equipo' })
  publicar(
    @Param('workshopId', ParseIntPipe) workshopId: number,
    @Body() { texto, fkEquipo }: CrearMensajeDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ) {
    return this.servicio.publicar(workshopId, texto, fkEquipo ?? null, usuario);
  }

  @Delete('mensajes/:id')
  @RequierePermiso(Accion.ORGANIZACION_VER)
  @ApiOperation({ summary: 'Borra un mensaje: el propio, o cualquiera quien organiza la edición' })
  eliminar(@Param('id', ParseIntPipe) id: number, @UsuarioActual() usuario: UsuarioAutenticado) {
    return this.servicio.eliminar(id, usuario);
  }
}
