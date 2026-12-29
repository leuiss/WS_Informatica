import {
  Controller, Delete, Get, Header, Logger, Param, ParseIntPipe, Post, Res, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { diskStorage } from 'multer';
import { mkdirSync } from 'node:fs';
import { extname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { pipeline } from 'node:stream';
import type { Response } from 'express';
import { ArchivosEquipoService } from './archivos-equipo.service';
import { RequierePermiso } from '../../common/decoradores/roles.decorador';
import { LimitarPeticiones } from '../../common/decoradores/limites.decorador';
import { LIMITES_PETICIONES } from '../../common/limites-peticiones';
import { LIMITE_SUBIDA_MAYOR } from '../../common/limites-subida';
import { directorioArchivosEquipo } from '../../common/almacenamiento';
import { tipoMimeDe } from '../../common/tipos-mime';
import { Accion } from '../../common/enums/accion.enum';
import { UsuarioActual } from '../../common/decoradores/usuario-actual.decorador';
import type { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';

const registro = new Logger('ArchivosEquipo');

/**
 * Los archivos del espacio de cada equipo. El guard deja pasar a quien es de
 * alguna organización («Ver el tablero»); a qué equipo alcanza y qué archivos
 * puede borrar lo decide el servicio. Nada aquí es público ni pasa por
 * `/api/archivos`.
 */
@ApiTags('Organización previa')
@ApiBearerAuth()
@Controller('organizacion')
export class ArchivosEquipoController {
  constructor(private readonly servicio: ArchivosEquipoService) {}

  @Get('equipos/:id/archivos')
  @RequierePermiso(Accion.ORGANIZACION_VER)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Los archivos del espacio de un equipo' })
  listar(@Param('id', ParseIntPipe) id: number, @UsuarioActual() usuario: UsuarioAutenticado) {
    return this.servicio.listar(id, usuario);
  }

  @Post('equipos/:id/archivos')
  @RequierePermiso(Accion.ORGANIZACION_VER)
  @LimitarPeticiones(LIMITES_PETICIONES.archivosEquipo)
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { archivo: { type: 'string', format: 'binary' } } } })
  @UseInterceptors(
    FileInterceptor('archivo', {
      storage: diskStorage({
        destination: (_peticion, _archivo, callback) => {
          const directorio = directorioArchivosEquipo();
          mkdirSync(directorio, { recursive: true });
          callback(null, directorio);
        },
        filename: (_peticion, archivo, callback) =>
          callback(null, `${randomUUID()}${extname(archivo.originalname)}`),
      }),
      // Como en el repositorio: Multer corta en el mayor de los límites y el
      // servicio aplica el de cada tipo.
      limits: { fileSize: LIMITE_SUBIDA_MAYOR },
      defParamCharset: 'utf8',
    }),
  )
  @ApiOperation({ summary: 'Sube un archivo al espacio de un equipo' })
  subir(
    @Param('id', ParseIntPipe) id: number,
    @UploadedFile() archivo: Express.Multer.File | undefined,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ) {
    return this.servicio.subir(id, archivo, usuario);
  }

  @Get('archivos/:id/descargar')
  @RequierePermiso(Accion.ORGANIZACION_VER)
  @ApiOperation({ summary: 'Descarga un archivo del espacio de un equipo' })
  async descargar(
    @Param('id', ParseIntPipe) id: number,
    @Res() respuesta: Response,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ) {
    const { archivo, flujo } = await this.servicio.abrirParaDescarga(id, usuario);
    const nombre = `${archivo.nombre}.${archivo.extension}`;

    respuesta.set({
      'Content-Type': tipoMimeDe(archivo.extension),
      'Cache-Control': 'private, no-store',
      'Content-Disposition':
        `attachment; filename="${nombre.replace(/[^\x20-\x7e]|"/g, '_')}"; ` +
        `filename*=UTF-8''${encodeURIComponent(nombre)}`,
      // Un archivo subido nunca debe ejecutarse como página de la plataforma.
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    });
    pipeline(flujo, respuesta, (error) => {
      if (error && (error as NodeJS.ErrnoException).code !== 'ERR_STREAM_PREMATURE_CLOSE') {
        registro.warn(`No se pudo terminar de enviar un archivo de equipo: ${error.message}`);
      }
    });
  }

  @Delete('archivos/:id')
  @RequierePermiso(Accion.ORGANIZACION_VER)
  @ApiOperation({ summary: 'Borra un archivo de un equipo: el propio, o cualquiera quien organiza la edición' })
  eliminar(@Param('id', ParseIntPipe) id: number, @UsuarioActual() usuario: UsuarioAutenticado) {
    return this.servicio.eliminar(id, usuario);
  }
}
