import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { existsSync, mkdirSync } from 'node:fs';
import type { ReadStream } from 'node:fs';
import { open, rm } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { ArchivoEquipo, MAXIMO_ARCHIVOS_EQUIPO } from './entidades/archivo-equipo.entidad';
import { Equipo } from './entidades/equipo.entidad';
import { claveDeNombre } from '../archivos/archivos.service';
import { borrarFicheros, directorioArchivosEquipo } from '../../common/almacenamiento';
import { LIMITES_SUBIDA, excesoDePeso, tipoDeSubida } from '../../common/limites-subida';
import { tipoMimeDe } from '../../common/tipos-mime';
import { Accion } from '../../common/enums/accion.enum';
import { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';
import { asegurarEnEquipo, puedeEnEdicion } from '../../common/rbac/alcance';

/** Un archivo del equipo tal como se lista: sin la ruta en disco. */
export interface ArchivoDeEquipo {
  id: number;
  nombre: string;
  extension: string;
  pesoBytes: number;
  fechaCreado: Date;
  fkEquipo: number;
  /** `null` si su cuenta se borró. */
  subidoPor: { id: number; nombreApellido: string } | null;
}

function publico(archivo: ArchivoEquipo): ArchivoDeEquipo {
  return {
    id: archivo.id,
    nombre: archivo.nombre,
    extension: archivo.extension,
    pesoBytes: archivo.pesoBytes,
    fechaCreado: archivo.fechaCreado,
    fkEquipo: archivo.fkEquipo,
    subidoPor: archivo.subidoPor
      ? { id: archivo.subidoPor.id, nombreApellido: archivo.subidoPor.nombreApellido }
      : null,
  };
}

/**
 * Los archivos del espacio de trabajo de cada equipo de la organización previa.
 *
 * Verlos, subirlos y descargarlos va con «Entrar al espacio de un equipo»: sus
 * colaboradores y quienes organizan la edición. Borrar, quien lo subió o quien
 * modera la organización («Borrar mensajes ajenos»). Para quien no es de la
 * organización de la edición no existen (404); dentro, un equipo ajeno
 * responde 403, como su conversación. Admiten los mismos tipos y pesos que los
 * documentos del repositorio.
 */
@Injectable()
export class ArchivosEquipoService {
  private readonly extensionesPermitidas: string[];

  constructor(
    config: ConfigService,
    @InjectRepository(ArchivoEquipo)
    private readonly archivos: Repository<ArchivoEquipo>,
    @InjectRepository(Equipo)
    private readonly equipos: Repository<Equipo>,
  ) {
    this.extensionesPermitidas = config.get<string[]>('archivos.extensionesPermitidas') ?? [];
    mkdirSync(directorioArchivosEquipo(), { recursive: true });
  }

  /** Del más nuevo al más antiguo. */
  async listar(equipoId: number, usuario: UsuarioAutenticado): Promise<ArchivoDeEquipo[]> {
    await this.equipoAlcanzable(equipoId, usuario);
    const archivos = await this.archivos.find({
      where: { fkEquipo: equipoId },
      relations: { subidoPor: true },
      order: { fechaCreado: 'DESC', id: 'DESC' },
    });
    return archivos.map(publico);
  }

  /** Registra un archivo que Multer ya escribió en disco; si algo falla, lo borra. */
  async subir(
    equipoId: number,
    archivo: Express.Multer.File | undefined,
    usuario: UsuarioAutenticado,
  ): Promise<ArchivoDeEquipo> {
    if (!archivo) throw new BadRequestException('Falta el archivo (campo «archivo»)');

    const extension = extname(archivo.originalname).slice(1).toLowerCase();
    const nombre = archivo.originalname.replace(/\.[^.]+$/, '');
    let id: number;
    try {
      await this.equipoAlcanzable(equipoId, usuario);
      this.validar(archivo, extension);

      id = await this.archivos.manager.transaction(async (manager) => {
        // El equipo bloqueado hasta guardar: dos subidas a la vez no pasan
        // juntas el tope ni repiten el nombre, y un equipo borrado a mitad ya
        // no está.
        const equipo = await manager.findOne(Equipo, {
          select: { id: true },
          where: { id: equipoId },
          lock: { mode: 'pessimistic_write' },
        });
        if (!equipo) throw new NotFoundException(`No existe el equipo ${equipoId}`);

        const existentes = await manager.find(ArchivoEquipo, {
          select: { id: true, nombre: true, extension: true },
          where: { fkEquipo: equipoId },
        });
        if (existentes.length >= MAXIMO_ARCHIVOS_EQUIPO) {
          throw new ConflictException(
            `Este equipo ya tiene ${MAXIMO_ARCHIVOS_EQUIPO} archivos, el máximo: borra alguno antes de subir otro.`,
          );
        }
        // Como los documentos de una actividad: dos con el mismo nombre no se
        // distinguirían en la lista ni al descargarlos.
        const nombreCompleto = `${nombre}.${extension}`;
        const clave = claveDeNombre(nombreCompleto);
        if (existentes.some((otro) => claveDeNombre(`${otro.nombre}.${otro.extension}`) === clave)) {
          throw new ConflictException(`Ya hay un archivo llamado «${nombreCompleto}» en este equipo`);
        }

        const guardado = await manager.save(manager.create(ArchivoEquipo, {
          nombre,
          extension,
          tipoMime: tipoMimeDe(extension),
          pesoBytes: archivo.size,
          path: resolve(archivo.path),
          fkEquipo: equipoId,
          fkSubidoPor: usuario.id,
        }));
        return guardado.id;
      });
    } catch (error) {
      // Multer ya lo escribió en disco: sin esto, cada subida rechazada
      // dejaría un fichero huérfano.
      await rm(archivo.path, { force: true });
      throw error;
    }

    return publico(await this.archivos.findOneOrFail({ where: { id }, relations: { subidoPor: true } }));
  }

  async abrirParaDescarga(id: number, usuario: UsuarioAutenticado): Promise<{
    archivo: ArchivoEquipo;
    flujo: ReadStream;
  }> {
    const archivo = await this.archivoAlcanzable(id, usuario);
    if (!existsSync(archivo.path)) {
      throw new NotFoundException('El archivo ya no está disponible en el almacenamiento');
    }
    try {
      return { archivo, flujo: (await open(archivo.path, 'r')).createReadStream() };
    } catch {
      throw new NotFoundException('El archivo ya no está disponible en el almacenamiento');
    }
  }

  /** Quien lo subió borra el suyo; los ajenos, quienes organizan la edición. */
  async eliminar(id: number, usuario: UsuarioAutenticado): Promise<{ eliminado: boolean }> {
    const archivo = await this.archivoAlcanzable(id, usuario);
    if (
      archivo.fkSubidoPor !== usuario.id &&
      !puedeEnEdicion(usuario, Accion.ORGANIZACION_MODERAR, archivo.equipo.fkWorkshop)
    ) {
      throw new ForbiddenException('Solo puedes borrar los archivos que subiste tú');
    }
    const { affected } = await this.archivos.delete(id);
    await borrarFicheros([archivo.path]);
    return { eliminado: (affected ?? 0) > 0 };
  }

  /**
   * Los mismos tipos que el repositorio (`archivos.extensionesPermitidas` en
   * config/configuracion.ts) y el mismo peso por tipo (`LIMITES_SUBIDA`).
   */
  private validar(archivo: Express.Multer.File, extension: string): void {
    if (!extension || (this.extensionesPermitidas.length && !this.extensionesPermitidas.includes(extension))) {
      throw new BadRequestException(
        `Extensión «${extension}» no permitida. Permitidas: ${this.extensionesPermitidas.join(', ')}`,
      );
    }
    const exceso = excesoDePeso(archivo.originalname, archivo.size, LIMITES_SUBIDA[tipoDeSubida(extension)]);
    if (exceso) throw new BadRequestException(exceso);
  }

  /** El equipo existe para quien es de la organización de su edición (404 si no); entrar, 403. */
  private async equipoAlcanzable(id: number, usuario: UsuarioAutenticado): Promise<Equipo> {
    const equipo = await this.equipos.findOne({ select: { id: true, fkWorkshop: true }, where: { id } });
    if (!equipo || !puedeEnEdicion(usuario, Accion.ORGANIZACION_VER, equipo.fkWorkshop)) {
      throw new NotFoundException(`No existe el equipo ${id}`);
    }
    asegurarEnEquipo(usuario, Accion.ORGANIZACION_ESPACIO, equipo, 'los archivos de este equipo');
    return equipo;
  }

  /** El archivo, con su ruta, con el mismo criterio que su equipo. */
  private async archivoAlcanzable(id: number, usuario: UsuarioAutenticado): Promise<ArchivoEquipo> {
    const archivo = await this.archivos
      .createQueryBuilder('archivo')
      .addSelect('archivo.path')
      .innerJoin('archivo.equipo', 'equipo')
      .addSelect(['equipo.id', 'equipo.fkWorkshop'])
      .where('archivo.id = :id', { id })
      .getOne();
    if (!archivo || !puedeEnEdicion(usuario, Accion.ORGANIZACION_VER, archivo.equipo.fkWorkshop)) {
      throw new NotFoundException(`No existe el archivo ${id}`);
    }
    asegurarEnEquipo(usuario, Accion.ORGANIZACION_ESPACIO, archivo.equipo, 'los archivos de este equipo');
    return archivo;
  }
}
