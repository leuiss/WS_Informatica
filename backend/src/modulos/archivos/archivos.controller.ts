import {
  Body, Controller, Delete, Get, Logger, Param, ParseIntPipe, Patch, Post, Query, Res,
  UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { diskStorage } from 'multer';
import { extname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Readable, pipeline } from 'node:stream';
import type { Response } from 'express';
import { ArchivosService } from './archivos.service';
import { SubirArchivoDto } from './dto/subir-archivo.dto';
import { OrdenarFotosDto } from './dto/ordenar-fotos.dto';
import { MoverFotoDto } from './dto/mover-foto.dto';
import { Publico } from '../../common/decoradores/publico.decorador';
import { RequierePermiso } from '../../common/decoradores/roles.decorador';
import { Accion } from '../../common/enums/accion.enum';
import { LIMITE_SUBIDA_MAYOR } from '../../common/limites-subida';
import { directorioArchivos } from '../../common/almacenamiento';
import { tipoMimeDe } from '../../common/tipos-mime';
import { UsuarioActual } from '../../common/decoradores/usuario-actual.decorador';
import type { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';

const registro = new Logger('Archivos');

/**
 * Envía el fichero con `pipeline` y no con `pipe`: si quien descarga cancela,
 * o la lectura falla a mitad, `pipeline` cierra los dos extremos. Con `pipe`
 * cada descarga cancelada dejaba el fichero abierto en el servidor, y un error
 * de lectura sin manejar tumbaba la API.
 */
function enviarFlujo(flujo: Readable, respuesta: Response): void {
  pipeline(flujo, respuesta, (error) => {
    // Cancelar la descarga no es un fallo del servidor.
    if (error && (error as NodeJS.ErrnoException).code !== 'ERR_STREAM_PREMATURE_CLOSE') {
      registro.warn(`No se pudo terminar de enviar un archivo: ${error.message}`);
    }
  });
}

@ApiTags('Archivos')
@Controller('archivos')
export class ArchivosController {
  constructor(private readonly servicio: ArchivosService) {}

  @Publico()
  @Get()
  @ApiOperation({
    summary: 'Lista archivos por edición, taller o exposición; con «galeria», solo sus fotos',
  })
  listar(
    @Query('workshopId') workshopId?: string,
    @Query('tallerId') tallerId?: string,
    @Query('exposicionId') exposicionId?: string,
    @Query('galeria') galeria?: string,
    @UsuarioActual() usuario?: UsuarioAutenticado,
  ) {
    return this.servicio.listar(
      {
        fkWorkshop: workshopId ? Number(workshopId) : undefined,
        fkTaller: tallerId ? Number(tallerId) : undefined,
        fkExposicion: exposicionId ? Number(exposicionId) : undefined,
        soloGaleria: galeria === 'true',
      },
      usuario,
    );
  }

  // Cualquiera de los tres: el servicio decide sobre qué destino. Un expositor
  // o tallerista solo adjunta a la exposición o el taller que tiene asignado,
  // y un organizador solo dentro de su edición vinculada.
  @Post()
  @RequierePermiso(
    Accion.REPOSITORIO_MODIFICAR, Accion.GALERIA_MODIFICAR,
    Accion.EXPOSITOR_ARCHIVOS, Accion.TALLERISTA_ARCHIVOS,
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        archivo: { type: 'string', format: 'binary' },
        fkWorkshop: { type: 'number' },
        fkTaller: { type: 'number' },
        fkExposicion: { type: 'number' },
        enGaleria: { type: 'boolean' },
        bloqueGaleria: { type: 'string', enum: ['evento', 'talleres'] },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('archivo', {
      storage: diskStorage({
        destination: (_peticion, _archivo, callback) => callback(null, directorioArchivos()),
        filename: (_peticion, archivo, callback) =>
          callback(null, `${randomUUID()}${extname(archivo.originalname)}`),
      }),
      // Multer corta la subida en cuanto pasa del mayor de los límites (un
      // zip), y borra lo que alcanzó a escribir: no se recibe entero. El
      // límite de cada tipo de archivo lo aplica el servicio (`LIMITES_SUBIDA`).
      limits: { fileSize: LIMITE_SUBIDA_MAYOR },
      // Los navegadores envían el nombre en UTF-8; multer lo lee por defecto
      // como latin1, y «Presentación.pdf» llegaba como «PresentaciÃ³n.pdf».
      defParamCharset: 'utf8',
    }),
  )
  @ApiOperation({ summary: 'Sube un documento (al repositorio, o como adjunto de una actividad)' })
  subir(
    @UploadedFile() archivo: Express.Multer.File | undefined,
    @Body() datos: SubirArchivoDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ) {
    return this.servicio.registrar(archivo, datos, usuario);
  }

  // Fila «Subir o eliminar fotos de la galería»: el servicio comprueba que sea
  // la edición vinculada del organizador.
  @Patch('galeria/:workshopId/orden')
  @RequierePermiso(Accion.GALERIA_MODIFICAR)
  @ApiOperation({ summary: 'Cambia el orden de las fotos de un bloque de la galería de una edición' })
  ordenarGaleria(
    @Param('workshopId', ParseIntPipe) workshopId: number,
    @Body() { bloque, ids }: OrdenarFotosDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ) {
    return this.servicio.ordenarGaleria(workshopId, bloque, ids, usuario);
  }

  // La misma fila que subir o quitar fotos: el servicio comprueba la edición.
  @Patch(':id/bloque')
  @RequierePermiso(Accion.GALERIA_MODIFICAR)
  @ApiOperation({ summary: 'Pasa una foto de la galería al otro bloque (evento principal o talleres)' })
  moverFoto(
    @Param('id', ParseIntPipe) id: number,
    @Body() { bloque }: MoverFotoDto,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ) {
    return this.servicio.moverFoto(id, bloque, usuario);
  }

  /**
   * Sirve la foto reducida **en línea**, para enseñarla en un `<img>`: es lo
   * que usa la galería. No cuenta una descarga, porque abrir la página no es
   * descargar.
   */
  @Publico()
  @Get(':id/miniatura')
  @ApiOperation({ summary: 'Sirve una foto reducida, en línea (la rejilla de la galería)' })
  async miniatura(
    @Param('id', ParseIntPipe) id: number,
    @Res() respuesta: Response,
    @UsuarioActual() usuario?: UsuarioAutenticado,
  ) {
    const { publico, tipo, flujo } = await this.servicio.abrirMiniatura(id, usuario);

    respuesta.set({
      'Content-Type': tipo,
      'Content-Disposition': 'inline',
      // Cada subida recibe un nombre único, así que el contenido de esta ruta
      // no cambia nunca: el navegador puede guardarla para siempre.
      'Cache-Control': publico ? 'public, max-age=31536000, immutable' : 'private, no-store',
      // Un archivo subido nunca debe ejecutarse como página de la plataforma,
      // aunque alguien abra esta dirección directamente.
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; img-src 'self'; sandbox",
    });
    enviarFlujo(flujo, respuesta);
  }

  @Publico()
  @Get(':id/descargar')
  @ApiOperation({ summary: 'Descarga un documento' })
  async descargar(
    @Param('id', ParseIntPipe) id: number,
    @Res() respuesta: Response,
    @UsuarioActual() usuario?: UsuarioAutenticado,
  ) {
    const { archivo, publico, flujo } = await this.servicio.abrirParaDescarga(id, usuario);
    const nombre = `${archivo.nombre}.${archivo.extension}`;

    respuesta.set({
      'Content-Type': tipoMimeDe(archivo.extension),
      'Cache-Control': publico ? 'no-cache' : 'private, no-store',
      // `filename` solo admite ASCII y rompe con comillas; `filename*` lleva
      // el nombre real («Presentación.pdf») codificado según la RFC 5987.
      'Content-Disposition':
        `attachment; filename="${nombre.replace(/[^\x20-\x7e]|"/g, '_')}"; ` +
        `filename*=UTF-8''${encodeURIComponent(nombre)}`,
      // Un documento subido nunca debe ejecutarse como página de la plataforma,
      // aunque alguien lo abra directamente en el navegador.
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
    });
    enviarFlujo(flujo, respuesta);
  }

  @Delete(':id')
  @RequierePermiso(
    Accion.REPOSITORIO_MODIFICAR, Accion.GALERIA_MODIFICAR,
    Accion.EXPOSITOR_ARCHIVOS, Accion.TALLERISTA_ARCHIVOS,
  )
  @ApiOperation({ summary: 'Borra un documento (la persona asignada, solo los de su actividad)' })
  eliminar(@Param('id', ParseIntPipe) id: number, @UsuarioActual() usuario: UsuarioAutenticado) {
    return this.servicio.eliminar(id, usuario);
  }
}
