import {
  Body, Controller, Delete, Get, Header, Param, ParseIntPipe, Patch, Post, Put,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { VivoService } from './vivo.service';
import { CrearPreguntaDto } from './dto/crear-pregunta.dto';
import { ModerarPreguntaDto } from './dto/moderar-pregunta.dto';
import { FijarSalaDto } from './dto/fijar-sala.dto';
import { CABECERA_DISPOSITIVO, Dispositivo } from './dispositivo.decorador';
import { Publico } from '../../common/decoradores/publico.decorador';
import { RequierePermiso } from '../../common/decoradores/roles.decorador';
import { FormularioPublico, LimitarPeticiones } from '../../common/decoradores/limites.decorador';
import { LIMITES_PETICIONES } from '../../common/limites-peticiones';
import { Accion } from '../../common/enums/accion.enum';
import { UsuarioActual } from '../../common/decoradores/usuario-actual.decorador';
import type { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';

const CABECERA = { name: CABECERA_DISPOSITIVO, description: 'Identificador del navegador (UUID)' };

/**
 * La sala en vivo de cada exposición. Participar —leer, preguntar y dar la
 * estrella— es público, como postular o inscribirse: lo que distingue a cada
 * persona es su navegador (`x-dispositivo`). Abrir, cerrar y moderar exige la
 * fila «Abrir o cerrar la sala en vivo y moderar sus preguntas», con alcance.
 */
@ApiTags('Sala en vivo')
@Controller('vivo')
export class VivoController {
  constructor(private readonly servicio: VivoService) {}

  // La página la pide cada pocos segundos mientras está abierta: nada en caché.
  @Publico()
  @Get('exposiciones/:id')
  @Header('Cache-Control', 'no-store')
  @ApiHeader({ ...CABECERA, required: false })
  @ApiOperation({ summary: 'Estado de la sala en vivo: abierta o no, estrellas y preguntas en orden cronológico' })
  ver(
    @Param('id', ParseIntPipe) id: number,
    @Dispositivo(true) dispositivo: string | null,
    @UsuarioActual() usuario?: UsuarioAutenticado,
  ) {
    return this.servicio.ver(id, usuario, dispositivo);
  }

  @Publico()
  @Post('exposiciones/:id/preguntas')
  @FormularioPublico(LIMITES_PETICIONES.vivo)
  @ApiHeader(CABECERA)
  @ApiOperation({ summary: 'Envía una pregunta a la exposición (con la sala abierta)' })
  preguntar(
    @Param('id', ParseIntPipe) id: number,
    @Body() datos: CrearPreguntaDto,
    @Dispositivo() dispositivo: string,
    @UsuarioActual() usuario?: UsuarioAutenticado,
  ) {
    return this.servicio.preguntar(id, datos, usuario, dispositivo);
  }

  @Publico()
  @Put('exposiciones/:id/estrella')
  @FormularioPublico(LIMITES_PETICIONES.vivo)
  @ApiHeader(CABECERA)
  @ApiOperation({ summary: 'Da la estrella de este navegador a la exposición (con la sala abierta)' })
  darEstrella(
    @Param('id', ParseIntPipe) id: number,
    @Dispositivo() dispositivo: string,
    @UsuarioActual() usuario?: UsuarioAutenticado,
  ) {
    return this.servicio.darEstrella(id, usuario, dispositivo);
  }

  // Sin captcha: quitar no suma nada, y volver a darla sí lo pide.
  @Publico()
  @Delete('exposiciones/:id/estrella')
  @LimitarPeticiones(LIMITES_PETICIONES.vivo)
  @ApiHeader(CABECERA)
  @ApiOperation({ summary: 'Quita la estrella de este navegador (con la sala abierta)' })
  quitarEstrella(
    @Param('id', ParseIntPipe) id: number,
    @Dispositivo() dispositivo: string,
    @UsuarioActual() usuario?: UsuarioAutenticado,
  ) {
    return this.servicio.quitarEstrella(id, usuario, dispositivo);
  }

  // El alcance —la persona asignada, el organizador de su edición— lo
  // comprueba el servicio, que conoce la exposición.
  @Patch('exposiciones/:id/sala')
  @RequierePermiso(Accion.EXPOSITOR_VIVO_GESTIONAR)
  @ApiOperation({ summary: 'Abre o cierra la sala en vivo de la exposición' })
  fijarSala(
    @Param('id', ParseIntPipe) id: number,
    @Body() { abierta }: FijarSalaDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ) {
    return this.servicio.fijarSala(id, abierta, usuario);
  }

  @Patch('preguntas/:id')
  @RequierePermiso(Accion.EXPOSITOR_VIVO_GESTIONAR)
  @ApiOperation({ summary: 'Muestra, oculta o marca como respondida una pregunta' })
  moderar(
    @Param('id', ParseIntPipe) id: number,
    @Body() { estado }: ModerarPreguntaDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ) {
    return this.servicio.moderar(id, estado, usuario);
  }
}
