import {
  BadRequestException, Injectable, Logger, NotFoundException, OnApplicationBootstrap, OnApplicationShutdown,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { existsSync, mkdirSync } from 'node:fs';
import { readdir, rename, rm, stat } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { extname, join } from 'node:path';
import sharp from 'sharp';
import { EXTENSIONES_MEDIO, EXTENSIONES_REDUCIBLES, PATRON_NOMBRE_MEDIO } from '../../common/validadores/medio';
import { LIMITES_SUBIDA, excesoDePeso, tipoDeSubida } from '../../common/limites-subida';
import {
  borrarMediosSinUso, directorioMedios, directorioMediosReducidos, rutaDeMedioReducido,
} from '../../common/almacenamiento';

const HORA = 60 * 60 * 1000;
export const ANTIGUEDAD_HUERFANO = 24 * HORA;
const INTERVALO_LIMPIEZA = HORA;

export interface MedioSubido {
  /** Ruta relativa a la API; es lo que se guarda en `contenidos` o en `imagen`. */
  ruta: string;
  nombre: string;
  pesoBytes: number;
}

/**
 * Imágenes y videos de los recuadros: portadas, fotos, logos.
 *
 * No tienen fila propia en la base de datos: su referencia es la ruta que
 * guarda quien los usa —`workshops.imagen`, las fotos de exposiciones y
 * talleres o un `contenidos` global—. Por eso no pasan por `archivos`, que
 * lista documentos: mezclarlos haría aparecer la portada de una edición en su
 * repositorio. El sustituido lo borra `borrarMediosSinUso`, si ya nadie lo usa.
 */
@Injectable()
export class MediosService implements OnApplicationBootstrap, OnApplicationShutdown {
  readonly directorio: string;
  private readonly registro = new Logger(MediosService.name);
  private limpieza?: NodeJS.Timeout;

  constructor(private readonly fuente: DataSource) {
    this.directorio = directorioMedios();
    if (!existsSync(this.directorio)) mkdirSync(this.directorio, { recursive: true });
  }

  onApplicationBootstrap(): void {
    const limpiar = () => void this.limpiarHuerfanos().catch((error: Error) =>
      this.registro.error(`No se pudieron limpiar los medios sin uso: ${error.message}`),
    );
    limpiar();
    this.limpieza = setInterval(limpiar, INTERVALO_LIMPIEZA);
    this.limpieza.unref();
  }

  onApplicationShutdown(): void {
    clearInterval(this.limpieza);
  }

  async limpiarHuerfanos(antiguedad = ANTIGUEDAD_HUERFANO): Promise<number> {
    const limite = Date.now() - antiguedad;
    const candidatos: string[] = [];
    for (const nombre of await readdir(this.directorio)) {
      if (!PATRON_NOMBRE_MEDIO.test(nombre)) continue;
      const datos = await stat(join(this.directorio, nombre)).catch(() => null);
      if (datos && datos.mtimeMs < limite) candidatos.push(`/medios/${nombre}`);
    }
    const borrados = await borrarMediosSinUso(this.fuente.manager, candidatos);
    if (borrados) this.registro.log(`Borrados ${borrados} medio(s) que nadie usaba`);
    return borrados;
  }

  async registrar(archivo: Express.Multer.File | undefined): Promise<MedioSubido> {
    if (!archivo) throw new BadRequestException('Falta el archivo (campo «archivo»)');

    const extension = extname(archivo.originalname).slice(1).toLowerCase();
    const esMedio = /^(image|video)\//.test(archivo.mimetype);

    if (!esMedio || !EXTENSIONES_MEDIO.includes(extension)) {
      // Multer ya lo escribió en disco: si no se borra, queda huérfano.
      await rm(archivo.path, { force: true });
      throw new BadRequestException(
        `«${archivo.originalname}» no es una imagen o video admitido (${EXTENSIONES_MEDIO.join(', ')})`,
      );
    }

    // Por su extensión: una foto, 1,6 MB; un SVG, 500 KB; un video, 20 MB. Que
    // un logo pese como mucho 500 KB, sea cual sea su formato, lo comprueba
    // el contenido al guardar su referencia: aquí no se sabe adónde va.
    const exceso = excesoDePeso(
      archivo.originalname, archivo.size, LIMITES_SUBIDA[tipoDeSubida(extension)],
    );
    if (exceso) {
      await rm(archivo.path, { force: true });
      throw new BadRequestException(exceso);
    }

    return {
      ruta: `/medios/${archivo.filename}`,
      nombre: archivo.originalname,
      pesoBytes: archivo.size,
    };
  }

  /**
   * Lo que se sirve de un medio: el original o, con `ancho`, una versión
   * reducida a ese ancho en WebP. La foto redonda de un expositor se enseña a
   * menos de 100 px, y el original podía medir 1600 y pesar 450 KB.
   *
   * La reducida se hace la primera vez que se pide y se guarda, como las
   * miniaturas de la galería; nunca agranda. Un SVG, un GIF o un video se
   * sirven tal cual, y si la imagen no se puede reducir, también.
   */
  async rutaParaServir(nombre: string, ancho?: number): Promise<string> {
    const original = this.rutaEnDisco(nombre);
    if (ancho === undefined || !EXTENSIONES_REDUCIBLES.includes(extname(nombre).slice(1))) return original;

    const ruta = rutaDeMedioReducido(nombre, ancho);
    if (existsSync(ruta)) return ruta;
    mkdirSync(directorioMediosReducidos(), { recursive: true });
    const temporal = `${ruta}.${randomUUID()}.parcial`;
    try {
      await sharp(original)
        .rotate()
        .resize({ width: ancho, withoutEnlargement: true })
        .webp({ quality: 80 })
        .toFile(temporal);
      await rename(temporal, ruta);
      return ruta;
    } catch (error) {
      await rm(temporal, { force: true });
      this.registro.warn(`No se pudo reducir el medio ${nombre}: ${(error as Error).message}`);
      return original;
    }
  }

  /** Ruta en disco de un medio, o 404 si el nombre no es de un medio. */
  rutaEnDisco(nombre: string): string {
    const ruta = join(this.directorio, nombre);
    if (!PATRON_NOMBRE_MEDIO.test(nombre) || !existsSync(ruta)) {
      throw new NotFoundException('No existe ese medio');
    }
    return ruta;
  }
}
