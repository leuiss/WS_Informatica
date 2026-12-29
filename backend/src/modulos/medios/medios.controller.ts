import {
  BadRequestException, Controller, Get, Param, Post, Query, Res, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { diskStorage } from 'multer';
import { mkdirSync } from 'node:fs';
import { extname } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Response } from 'express';
import { MediosService } from './medios.service';
import { ACCIONES_DE_RECUADROS, GuardSubidaMedios } from './guard-subida-medios';
import { Publico } from '../../common/decoradores/publico.decorador';
import { RequierePermiso } from '../../common/decoradores/roles.decorador';
import { LimitarPeticiones } from '../../common/decoradores/limites.decorador';
import { LIMITES_PETICIONES } from '../../common/limites-peticiones';
import { LIMITES_SUBIDA } from '../../common/limites-subida';
import { directorioMedios } from '../../common/almacenamiento';
import { ANCHOS_MEDIO } from '../../common/validadores/medio';

/**
 * El mayor que acepta un recuadro, un video: Multer corta ahí la subida. El
 * límite de cada tipo lo aplica el servicio (`LIMITES_SUBIDA`).
 */
const TAMANO_MAXIMO_BYTES = LIMITES_SUBIDA.video;

/**
 * Medios de los recuadros. No hay ruta para borrarlos: el archivo sustituido
 * lo borra el servidor al guardar la nueva referencia (en `workshops`,
 * `exposiciones`, `talleres` o `contenidos`), que es donde se comprueba quién
 * puede tocar cada recuadro, y solo si ya nadie lo usa. Una ruta de borrado
 * por nombre dejaría a cualquiera con permiso de subida borrar la portada de otro.
 */
@ApiTags('Medios')
@Controller('medios')
export class MediosController {
  constructor(private readonly servicio: MediosService) {}

  /**
   * Suben quienes editan algún recuadro: el administrador (inicio y logos),
   * los organizadores (su edición) y la persona asignada a una exposición o un
   * taller, para su foto. Qué recuadro puede tocar cada uno lo decide el
   * guardado de su referencia.
   */
  @Post()
  @RequierePermiso(...ACCIONES_DE_RECUADROS)
  @LimitarPeticiones(LIMITES_PETICIONES.medios, GuardSubidaMedios)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', properties: { archivo: { type: 'string', format: 'binary' } } },
  })
  @UseInterceptors(
    FileInterceptor('archivo', {
      storage: diskStorage({
        destination: (_peticion, _archivo, callback) => {
          const directorio = directorioMedios();
          mkdirSync(directorio, { recursive: true });
          callback(null, directorio);
        },
        filename: (_peticion, archivo, callback) =>
          callback(null, `${randomUUID()}${extname(archivo.originalname).toLowerCase()}`),
      }),
      limits: { fileSize: TAMANO_MAXIMO_BYTES },
      // Los navegadores envían el nombre en UTF-8; multer lo lee por defecto
      // como latin1 y estropearía cualquier nombre con tildes o eñes.
      defParamCharset: 'utf8',
    }),
  )
  @ApiOperation({ summary: 'Sube una imagen o un video para un recuadro' })
  subir(@UploadedFile() archivo: Express.Multer.File | undefined) {
    return this.servicio.registrar(archivo);
  }

  @Publico()
  @Get(':nombre')
  @ApiOperation({ summary: 'Sirve una imagen o un video; con «ancho», una versión reducida' })
  @ApiQuery({ name: 'ancho', required: false, enum: [...ANCHOS_MEDIO] })
  async servir(
    @Param('nombre') nombre: string,
    @Query('ancho') ancho: string | undefined,
    @Res() respuesta: Response,
  ) {
    const anchoPedido = ancho === undefined ? undefined : Number(ancho);
    if (anchoPedido !== undefined && !(ANCHOS_MEDIO as readonly number[]).includes(anchoPedido)) {
      throw new BadRequestException(`El ancho debe ser uno de estos: ${ANCHOS_MEDIO.join(', ')}`);
    }
    respuesta.sendFile(await this.servicio.rutaParaServir(nombre, anchoPedido), {
      headers: {
        // Cada subida recibe un nombre nuevo: el contenido de una ruta nunca
        // cambia, así que el navegador puede guardarla para siempre.
        'Cache-Control': 'public, max-age=31536000, immutable',
        // Un SVG es un documento capaz de ejecutar scripts. Con esto, abrirlo
        // directamente no puede actuar como una página de la plataforma.
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      },
    });
  }
}
