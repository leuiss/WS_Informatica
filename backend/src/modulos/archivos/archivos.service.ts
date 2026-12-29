import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, QueryFailedError, Repository } from 'typeorm';
import { existsSync, mkdirSync } from 'node:fs';
import type { ReadStream } from 'node:fs';
import { open, rename, rm } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { extname, resolve } from 'node:path';
import sharp from 'sharp';
import { Archivo, BloqueGaleria, NOMBRES_BLOQUE_GALERIA } from './entidades/archivo.entidad';
import {
  borrarFicheros, directorioArchivos, directorioMiniaturas, rutaDeMiniatura,
} from '../../common/almacenamiento';
import { tipoMimeDe } from '../../common/tipos-mime';
import { MENSAJE_BLOQUE_GALERIA, SubirArchivoDto } from './dto/subir-archivo.dto';
import { unirPersonaPublica } from '../usuarios/personas';
import { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';
import { puedeVerPrivadas } from '../../common/rbac/privadas';
import { asegurarEnEdicion, asegurarSobreActividad } from '../../common/rbac/alcance';
import { Accion } from '../../common/enums/accion.enum';
import {
  LIMITES_SUBIDA, MAXIMO_DOCUMENTOS_ACTIVIDAD, MAXIMO_FOTOS_GALERIA, excesoDePeso, tipoDeSubida,
} from '../../common/limites-subida';
import { Taller } from '../talleres/entidades/taller.entidad';
import { Exposicion } from '../expositores/entidades/exposicion.entidad';
import { Workshop } from '../workshops/entidades/workshop.entidad';

/**
 * Lo único que acepta la galería. Es un subconjunto de los tipos admitidos
 * (`archivos.extensionesPermitidas` en config/configuracion.ts), que siguen
 * mandando: si se quita `png` de allí, tampoco se podrán subir fotos png. Lo repite `EXTENSIONES_SUBIDA.galeria` del frontend
 * (`core/modelos/limites-subida.modelo.ts`): si cambia uno, cambia el otro.
 */
const EXTENSIONES_DE_IMAGEN = ['png', 'jpg', 'jpeg'];

export const ANCHO_MINIATURA = 800;

/**
 * Con qué se compara si dos documentos se llaman igual: el nombre completo
 * («test.jpg»), sin distinguir mayúsculas —en Windows y macOS, «Test.jpg» y
 * «test.jpg» son el mismo archivo— y con las tildes escritas siempre igual,
 * porque macOS las envía descompuestas («o» + «´»).
 *
 * El frontend repite la regla (`claveDeNombre` en `archivo.modelo.ts`), para
 * avisar al elegir los archivos: al cambiar una, cambia la otra.
 */
export function claveDeNombre(nombreCompleto: string): string {
  return nombreCompleto.normalize('NFC').toLowerCase();
}

export interface FiltrosArchivos {
  fkWorkshop?: number;
  fkTaller?: number;
  fkExposicion?: number;
  /** Solo las fotos de la galería de una edición. */
  soloGaleria?: boolean;
  /**
   * Vista del repositorio: deja fuera las fotos de la galería y trae cargados
   * la edición y la actividad de cada archivo, para poder decir de dónde sale.
   *
   * Cambia además el filtro por edición: un adjunto no guarda la suya —la
   * hereda de su taller o su exposición—, así que se busca también por ahí.
   */
  conOrigen?: boolean;
}

/**
 * Subida, descarga y borrado de documentos: el repositorio de cada edición, las
 * fotos de su galería y los adjuntos de talleres y exposiciones. Las imágenes
 * de los recuadros no pasan por aquí, sino por el módulo `medios`.
 *
 * Almacenamiento en disco local dentro del contenedor (volumen de Docker).
 * Si más adelante se migra a S3/MinIO, solo cambia dónde apunta `path`.
 */
@Injectable()
export class ArchivosService {
  private readonly extensionesPermitidas: string[];

  constructor(
    private readonly config: ConfigService,
    @InjectRepository(Archivo)
    private readonly repositorio: Repository<Archivo>,
  ) {
    this.extensionesPermitidas = this.config.get<string[]>('archivos.extensionesPermitidas') ?? [];

    const directorio = directorioArchivos();
    if (!existsSync(directorio)) {
      mkdirSync(directorio, { recursive: true });
    }
  }

  /**
   * Los archivos de una edición privada —o de un taller o exposición de una
   * edición privada— no aparecen en los listados de quien no puede verla.
   */
  listar(filtros: FiltrosArchivos, usuario?: UsuarioAutenticado): Promise<Archivo[]> {
    const consulta = unirPersonaPublica(
      this.repositorio.createQueryBuilder('archivo'),
      'archivo.subidoPor',
      'subidoPor',
    );

    // La galería, en el orden que le dieron (`ordenGaleria`, el más alto
    // primero); lo demás, del más nuevo al más antiguo.
    if (filtros.soloGaleria) consulta.orderBy('archivo.ordenGaleria', 'DESC', 'NULLS LAST');
    consulta.addOrderBy('archivo.fechaCreado', 'DESC');

    // Las mismas uniones sirven para dos cosas: esconder lo que cuelga de una
    // edición privada y, con `conOrigen`, contar de dónde sale cada archivo.
    const escondePrivadas = !puedeVerPrivadas(usuario);
    if (filtros.conOrigen || escondePrivadas) {
      consulta
        .leftJoin('archivo.workshop', 'edicion')
        .leftJoin('archivo.taller', 'taller')
        .leftJoin('taller.workshop', 'edicionDelTaller')
        .leftJoin('archivo.exposicion', 'exposicion')
        .leftJoin('exposicion.workshop', 'edicionDeLaExposicion');
    }

    if (filtros.conOrigen) {
      consulta.addSelect([
        'edicion.id', 'edicion.titulo', 'edicion.fecha', 'edicion.ordenVisual',
        'taller.id', 'taller.titulo', 'taller.nomTalleristas', 'taller.fkTallerista',
        'edicionDelTaller.id', 'edicionDelTaller.titulo', 'edicionDelTaller.fecha', 'edicionDelTaller.ordenVisual',
        'exposicion.id', 'exposicion.titulo', 'exposicion.nomExpositores', 'exposicion.fkExpositor',
        'edicionDeLaExposicion.id', 'edicionDeLaExposicion.titulo', 'edicionDeLaExposicion.fecha',
        'edicionDeLaExposicion.ordenVisual',
      ]);
      // `IS NOT TRUE` y no `= false`: las filas anteriores a la galería tienen
      // `NULL`, que significa lo mismo que `false`.
      consulta.andWhere('archivo.enGaleria IS NOT TRUE');
    }

    if (filtros.soloGaleria) {
      consulta.andWhere('archivo.enGaleria = true');
    }

    if (filtros.fkWorkshop) {
      consulta.andWhere(
        filtros.conOrigen
          ? '(archivo.fkWorkshop = :fkWorkshop OR taller.fkWorkshop = :fkWorkshop' +
              ' OR exposicion.fkWorkshop = :fkWorkshop)'
          : 'archivo.fkWorkshop = :fkWorkshop',
        { fkWorkshop: filtros.fkWorkshop },
      );
    }

    for (const campo of ['fkTaller', 'fkExposicion'] as const) {
      if (filtros[campo]) {
        consulta.andWhere(`archivo.${campo} = :${campo}`, { [campo]: filtros[campo] });
      }
    }

    if (escondePrivadas) {
      consulta
        .andWhere('(edicion.id IS NULL OR edicion.estado = true)')
        .andWhere('(edicionDelTaller.id IS NULL OR edicionDelTaller.estado = true)')
        .andWhere('(edicionDeLaExposicion.id IS NULL OR edicionDeLaExposicion.estado = true)');
    }

    return consulta.getMany();
  }

  /**
   * Con `soloImagenes`, además de lo de siempre exige que sea una foto: es lo
   * que pide la galería, donde un PDF o un zip solo dejarían un recuadro roto
   * en la rejilla. El `accept` del navegador filtra el diálogo de archivos,
   * pero no vale como defensa: quien llame a la API se lo salta.
   */
  validar(archivo: Express.Multer.File, soloImagenes = false): void {
    const extension = extname(archivo.originalname).slice(1).toLowerCase();

    if (soloImagenes && !EXTENSIONES_DE_IMAGEN.includes(extension)) {
      throw new BadRequestException(
        `La galería solo admite imágenes (${EXTENSIONES_DE_IMAGEN.join(', ')}), y «${extension}» no lo es`,
      );
    }

    if (this.extensionesPermitidas.length && !this.extensionesPermitidas.includes(extension)) {
      throw new BadRequestException(
        `Extensión «${extension}» no permitida. Permitidas: ${this.extensionesPermitidas.join(', ')}`,
      );
    }
    // Por su extensión: una foto, 1,6 MB; un zip, 30 MB; un PDF, 15 MB…
    const exceso = excesoDePeso(
      archivo.originalname, archivo.size, LIMITES_SUBIDA[tipoDeSubida(extension)],
    );
    if (exceso) throw new BadRequestException(exceso);
  }

  /** Registra en base de datos un archivo ya escrito en disco por Multer. */
  async registrar(
    archivo: Express.Multer.File | undefined,
    datos: SubirArchivoDto,
    usuario: UsuarioAutenticado,
  ): Promise<Archivo> {
    if (!archivo) throw new BadRequestException('Falta el archivo (campo «archivo»)');

    try {
      this.validarDestino(datos);
      this.validar(archivo, datos.enGaleria === true);
      await this.asegurarPermisoSobre(datos, usuario);
    } catch (error) {
      // Multer ya lo escribió en disco antes de validar: sin esto, cada
      // subida rechazada dejaría un fichero huérfano en el almacenamiento.
      await rm(archivo.path, { force: true });
      throw error;
    }

    const nombre = archivo.originalname.replace(/\.[^.]+$/, '');
    const extension = extname(archivo.originalname).slice(1).toLowerCase();

    let guardado: Archivo;
    try {
      guardado = await this.repositorio.manager.transaction(async (manager) => {
        await this.asegurarNombreLibre(manager, datos, `${nombre}.${extension}`);
        // `asegurarTope` deja la edición bloqueada: dos fotos subidas a la vez
        // no reciben el mismo lugar en su bloque de la galería.
        await this.asegurarTope(manager, datos);
        const bloqueGaleria = datos.enGaleria ? datos.bloqueGaleria! : null;
        const ordenGaleria = bloqueGaleria
          ? await this.siguienteDeGaleria(manager, datos.fkWorkshop!, bloqueGaleria)
          : null;
        return manager.save(
          manager.create(Archivo, {
            nombre,
            extension,
            tipoMime: tipoMimeDe(extension),
            pesoBytes: archivo.size,
            // Multer ya lo guardó con un nombre único; `path` es donde quedó.
            path: resolve(archivo.path),
            fkWorkshop: datos.fkWorkshop ?? null,
            fkTaller: datos.fkTaller ?? null,
            fkExposicion: datos.fkExposicion ?? null,
            enGaleria: datos.enGaleria ?? null,
            bloqueGaleria,
            ordenGaleria,
            fkSubidoPor: usuario.id,
          }),
        );
      });
    } catch (error) {
      await rm(archivo.path, { force: true });
      // Apuntar a una edición, taller o exposición que no existe es un error
      // de quien sube (23503: violación de clave foránea), no del servidor.
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === '23503'
      ) {
        throw new BadRequestException('La edición, el taller o la exposición indicados no existen');
      }
      throw error;
    }

    // Con la parte pública de quien lo subió, igual que en los listados: así
    // quien sube ve su nombre sin tener que volver a pedir la lista.
    return unirPersonaPublica(this.repositorio.createQueryBuilder('archivo'), 'archivo.subidoPor', 'subidoPor')
      .where('archivo.id = :id', { id: guardado.id })
      .getOneOrFail();
  }

  /** Devuelve un stream listo para responder la descarga, y la cuenta. */
  async abrirParaDescarga(id: number, usuario?: UsuarioAutenticado) {
    const { archivo, publico } = await this.localizar(id, usuario);
    // Se abre antes de contar: un fichero que ya no se puede leer no es una descarga.
    const flujo = await abrirFlujo(archivo.path);
    await this.repositorio.increment({ id }, 'nroDescargas', 1);
    return { archivo, publico, flujo };
  }

  /**
   * La foto reducida, sin contar una descarga.
   *
   * Lo usa la galería, que muestra cada foto en un `<img>`: sumar una descarga
   * por cada vez que alguien abre la página falsearía el contador.
   */
  async abrirMiniatura(id: number, usuario?: UsuarioAutenticado) {
    const { archivo, publico } = await this.localizar(id, usuario);
    if (!EXTENSIONES_DE_IMAGEN.includes(archivo.extension)) {
      throw new NotFoundException(`El archivo ${id} no es una foto`);
    }

    const ruta = rutaDeMiniatura(archivo.path);
    if (!existsSync(ruta)) {
      mkdirSync(directorioMiniaturas(), { recursive: true });
      const temporal = `${ruta}.${randomUUID()}.parcial`;
      try {
        await sharp(archivo.path)
          .rotate()
          .resize({ width: ANCHO_MINIATURA, withoutEnlargement: true })
          .webp({ quality: 78 })
          .toFile(temporal);
        await rename(temporal, ruta);
      } catch {
        await rm(temporal, { force: true });
        return { publico, tipo: tipoMimeDe(archivo.extension), flujo: await abrirFlujo(archivo.path) };
      }
    }
    return { publico, tipo: 'image/webp', flujo: await abrirFlujo(ruta) };
  }

  private async localizar(id: number, usuario?: UsuarioAutenticado) {
    const archivo = await this.repositorio
      .createQueryBuilder('archivo')
      .addSelect('archivo.path')
      .leftJoin('archivo.workshop', 'edicion')
      .leftJoin('archivo.taller', 'taller')
      .leftJoin('taller.workshop', 'edicionDelTaller')
      .leftJoin('archivo.exposicion', 'exposicion')
      .leftJoin('exposicion.workshop', 'edicionDeLaExposicion')
      .addSelect([
        'edicion.id', 'edicion.estado',
        'taller.id', 'taller.fkTallerista', 'edicionDelTaller.id', 'edicionDelTaller.estado',
        'exposicion.id', 'exposicion.fkExpositor', 'edicionDeLaExposicion.id', 'edicionDeLaExposicion.estado',
      ])
      .where('archivo.id = :id', { id })
      .getOne();

    const publico = !!archivo && esDeEdicionPublica(archivo);
    if (!archivo || !(publico || puedeVerPrivado(archivo, usuario))) {
      throw new NotFoundException(`No existe el archivo ${id}`);
    }
    if (!existsSync(archivo.path)) {
      throw new NotFoundException('El archivo ya no está disponible en el almacenamiento');
    }
    return { archivo, publico };
  }

  /**
   * Fija el orden de un bloque de la galería de una edición: `ids` va de la
   * foto que se ve primero a la que se ve al final, y tiene que traer todas las
   * del bloque, ni una más ni una menos. Es la fila «Subir o eliminar fotos de
   * la galería»: el organizador, solo en su edición vinculada.
   */
  async ordenarGaleria(
    fkWorkshop: number,
    bloque: BloqueGaleria,
    ids: number[],
    usuario: UsuarioAutenticado,
  ): Promise<Pick<Archivo, 'id' | 'ordenGaleria'>[]> {
    asegurarEnEdicion(usuario, Accion.GALERIA_MODIFICAR, fkWorkshop, 'la galería de esta edición');

    return this.repositorio.manager.transaction(async (manager) => {
      // Bloqueada, como al subir: una foto nueva no se cuela a mitad.
      const edicion = await manager.findOne(Workshop, {
        where: { id: fkWorkshop },
        lock: { mode: 'pessimistic_write' },
      });
      if (!edicion) throw new NotFoundException(`No existe la edición ${fkWorkshop}`);

      const fotos = await manager.find(Archivo, {
        select: { id: true },
        where: { fkWorkshop, enGaleria: true, bloqueGaleria: bloque },
      });
      const existentes = new Set(fotos.map(({ id }) => id));
      if (ids.length !== existentes.size || ids.some((id) => !existentes.has(id))) {
        throw new ConflictException(
          'Las fotos de la galería cambiaron mientras las ordenabas. Recarga la página e inténtalo de nuevo.',
        );
      }

      const ordenes = ids.map((_, posicion) => ids.length - posicion);
      await manager.query(
        `UPDATE "archivos" AS a SET "orden_galeria" = v.orden
         FROM unnest($1::int[], $2::int[]) AS v(id, orden) WHERE a."id" = v.id`,
        [ids, ordenes],
      );
      return ids.map((id, posicion) => ({ id, ordenGaleria: ordenes[posicion] }));
    });
  }

  /**
   * Pasa una foto de la galería al otro bloque. Llega al principio del nuevo,
   * como una recién subida, y cuenta para su tope. Misma fila que subirla o
   * quitarla: el organizador, solo en su edición vinculada.
   */
  async moverFoto(
    id: number,
    bloque: BloqueGaleria,
    usuario: UsuarioAutenticado,
  ): Promise<Pick<Archivo, 'id' | 'bloqueGaleria' | 'ordenGaleria'>> {
    const foto = await this.repositorio.findOne({
      select: { id: true, fkWorkshop: true, enGaleria: true, bloqueGaleria: true, ordenGaleria: true },
      where: { id },
    });
    if (!foto) throw new NotFoundException(`No existe el archivo ${id}`);
    if (!foto.enGaleria || foto.fkWorkshop === null) {
      throw new BadRequestException('Solo las fotos de la galería se mueven de bloque');
    }
    asegurarEnEdicion(usuario, Accion.GALERIA_MODIFICAR, foto.fkWorkshop, 'la galería de esta edición');
    if (foto.bloqueGaleria === bloque) {
      return { id: foto.id, bloqueGaleria: foto.bloqueGaleria, ordenGaleria: foto.ordenGaleria };
    }

    const fkWorkshop = foto.fkWorkshop;
    return this.repositorio.manager.transaction(async (manager) => {
      // La edición bloqueada, como al subir: el tope y el lugar no se pisan con otra subida.
      await manager.findOne(Workshop, { where: { id: fkWorkshop }, lock: { mode: 'pessimistic_write' } });
      await this.asegurarHueco(manager, fkWorkshop, bloque);
      const ordenGaleria = await this.siguienteDeGaleria(manager, fkWorkshop, bloque);
      const { affected } = await manager.update(
        Archivo, { id, enGaleria: true }, { bloqueGaleria: bloque, ordenGaleria },
      );
      if (!affected) throw new NotFoundException(`No existe el archivo ${id}`);
      return { id, bloqueGaleria: bloque, ordenGaleria };
    });
  }

  /** El lugar de una foto recién llegada a su bloque: el siguiente al más alto, para que se vea primero. */
  private async siguienteDeGaleria(
    manager: EntityManager,
    fkWorkshop: number,
    bloque: BloqueGaleria,
  ): Promise<number> {
    const [{ siguiente }]: { siguiente: number }[] = await manager.query(
      `SELECT COALESCE(MAX("orden_galeria"), 0)::int + 1 AS siguiente
       FROM "archivos" WHERE "fk_workshop" = $1 AND "en_galeria" = true AND "bloque_galeria" = $2`,
      [fkWorkshop, bloque],
    );
    return siguiente;
  }

  /** 409 si el bloque ya tiene todas las fotos que admite. Con la edición ya bloqueada. */
  private async asegurarHueco(manager: EntityManager, fkWorkshop: number, bloque: BloqueGaleria): Promise<void> {
    const fotos = await manager.count(Archivo, { where: { fkWorkshop, enGaleria: true, bloqueGaleria: bloque } });
    if (fotos >= MAXIMO_FOTOS_GALERIA) {
      throw new ConflictException(
        `El bloque «${NOMBRES_BLOQUE_GALERIA[bloque]}» de la galería ya tiene ${MAXIMO_FOTOS_GALERIA} fotos, ` +
          'el máximo: quita alguna antes de agregar otra.',
      );
    }
  }

  /** Borra la fila y el fichero: una fila sin fichero no sirve, y al revés tampoco. */
  async eliminar(id: number, usuario: UsuarioAutenticado): Promise<{ eliminado: boolean }> {
    const archivo = await this.repositorio
      .createQueryBuilder('archivo')
      .addSelect('archivo.path')
      .where('archivo.id = :id', { id })
      .getOne();
    if (!archivo) throw new NotFoundException(`No existe el archivo ${id}`);
    await this.asegurarPermisoSobre(archivo, usuario);

    await this.repositorio.delete(id);
    await borrarFicheros([archivo.path]);
    return { eliminado: true };
  }

  /**
   * Un archivo pertenece a una sola cosa: a una actividad (adjunto de un
   * taller o una exposición) o a una edición (pieza de su repositorio o, si
   * viene marcada, foto de su galería). La base de datos lo exige también
   * (`chk_archivos_destino`).
   *
   * Con dos claves a la vez el permiso se comprobaba sobre una y el archivo
   * aparecía en la otra: un organizador podía colgar documentos en el taller
   * de una edición ajena indicando además la suya.
   */
  private validarDestino(datos: SubirArchivoDto): void {
    const destinos = [datos.fkWorkshop, datos.fkTaller, datos.fkExposicion]
      .filter((clave) => clave !== undefined && clave !== null).length;
    if (destinos !== 1) {
      throw new BadRequestException(
        'Indica a qué pertenece el archivo: una edición, un taller o una exposición, y solo uno de ellos',
      );
    }
    if (datos.enGaleria && !datos.fkWorkshop) {
      throw new BadRequestException('Una foto de la galería pertenece a una edición, no a una actividad');
    }
    if (datos.enGaleria && !datos.bloqueGaleria) {
      throw new BadRequestException(MENSAJE_BLOQUE_GALERIA);
    }
    if (!datos.enGaleria && datos.bloqueGaleria) {
      throw new BadRequestException('Solo una foto de la galería va en un bloque de la galería');
    }
  }

  /**
   * Un taller o una exposición no tienen dos documentos con el mismo nombre:
   * «test.jpg» y «test.pdf» conviven, dos «test.jpg» no, porque en su lista y
   * al descargarlos no habría cómo distinguirlos. El repositorio y la galería
   * de una edición no tienen esta regla.
   *
   * La fila de la actividad queda bloqueada hasta guardar, como al inscribirse
   * en un taller: dos subidas simultáneas con el mismo nombre se esperan, y la
   * segunda ya ve la primera.
   */
  private async asegurarNombreLibre(
    manager: EntityManager,
    destino: SubirArchivoDto,
    nombreCompleto: string,
  ): Promise<void> {
    let documentos: Pick<Archivo, 'nombre' | 'extension'>[];
    let donde: string;
    const columnas = { nombre: true, extension: true } as const;

    if (destino.fkTaller) {
      await manager.findOne(Taller, { where: { id: destino.fkTaller }, lock: { mode: 'pessimistic_write' } });
      documentos = await manager.find(Archivo, { select: columnas, where: { fkTaller: destino.fkTaller } });
      donde = 'este taller';
    } else if (destino.fkExposicion) {
      await manager.findOne(Exposicion, { where: { id: destino.fkExposicion }, lock: { mode: 'pessimistic_write' } });
      documentos = await manager.find(Archivo, { select: columnas, where: { fkExposicion: destino.fkExposicion } });
      donde = 'esta exposición';
    } else {
      return;
    }

    const clave = claveDeNombre(nombreCompleto);
    if (documentos.some((d) => claveDeNombre(`${d.nombre}.${d.extension}`) === clave)) {
      throw new ConflictException(`Ya hay un documento llamado «${nombreCompleto}» en ${donde}`);
    }
  }

  private async asegurarTope(manager: EntityManager, destino: SubirArchivoDto): Promise<void> {
    const bloqueo = { mode: 'pessimistic_write' as const };

    if (destino.fkTaller || destino.fkExposicion) {
      const enTaller = !!destino.fkTaller;
      if (enTaller) await manager.findOne(Taller, { where: { id: destino.fkTaller }, lock: bloqueo });
      else await manager.findOne(Exposicion, { where: { id: destino.fkExposicion }, lock: bloqueo });
      const documentos = await manager.count(Archivo, {
        where: enTaller ? { fkTaller: destino.fkTaller } : { fkExposicion: destino.fkExposicion },
      });
      if (documentos >= MAXIMO_DOCUMENTOS_ACTIVIDAD) {
        throw new ConflictException(
          `${enTaller ? 'Este taller' : 'Esta exposición'} ya tiene ${MAXIMO_DOCUMENTOS_ACTIVIDAD} documentos, ` +
            'el máximo: quita alguno antes de subir otro.',
        );
      }
      return;
    }

    if (!destino.enGaleria) return;
    await manager.findOne(Workshop, { where: { id: destino.fkWorkshop }, lock: bloqueo });
    await this.asegurarHueco(manager, destino.fkWorkshop!, destino.bloqueGaleria!);
  }

  /**
   * Quién puede subir o borrar este documento, según a qué pertenezca.
   *
   * De ahí salen las cuatro filas de la Tabla RBAC v13 que se aplican aquí:
   * «Subir o eliminar archivos del taller», «…de la exposición», «…del
   * repositorio» y «Subir o eliminar fotos de la galería». En las cuatro, el
   * organizador alcanza solo a su edición vinculada.
   */
  private async asegurarPermisoSobre(
    destino: {
      fkWorkshop?: number | null;
      fkTaller?: number | null;
      fkExposicion?: number | null;
      enGaleria?: boolean | null;
    },
    usuario: UsuarioAutenticado,
  ): Promise<void> {
    if (destino.fkTaller) {
      const taller = await this.repositorio.manager.findOne(Taller, {
        where: { id: destino.fkTaller },
      });
      if (!taller) throw new BadRequestException(`No existe el taller ${destino.fkTaller}`);
      asegurarSobreActividad(
        usuario,
        Accion.TALLERISTA_ARCHIVOS,
        taller.fkWorkshop,
        taller.fkTallerista,
        'los archivos de este taller',
      );
      return;
    }

    if (destino.fkExposicion) {
      const exposicion = await this.repositorio.manager.findOne(Exposicion, {
        where: { id: destino.fkExposicion },
      });
      if (!exposicion) throw new BadRequestException(`No existe la exposición ${destino.fkExposicion}`);
      asegurarSobreActividad(
        usuario,
        Accion.EXPOSITOR_ARCHIVOS,
        exposicion.fkWorkshop,
        exposicion.fkExpositor,
        'los archivos de esta exposición',
      );
      return;
    }

    asegurarEnEdicion(
      usuario,
      destino.enGaleria ? Accion.GALERIA_MODIFICAR : Accion.REPOSITORIO_MODIFICAR,
      destino.fkWorkshop,
      destino.enGaleria ? 'la galería de esta edición' : 'el repositorio de esta edición',
    );
  }

}

/**
 * Abre el fichero antes de empezar a responder. Si ya no está o no se puede
 * leer, el error llega aquí como un 404 normal, y no como un evento del stream
 * que nadie escucha: ese tumbaba el proceso entero de la API.
 */
async function abrirFlujo(ruta: string): Promise<ReadStream> {
  try {
    return (await open(ruta, 'r')).createReadStream();
  } catch {
    throw new NotFoundException('El archivo ya no está disponible en el almacenamiento');
  }
}

function esDeEdicionPublica(archivo: Archivo): boolean {
  const edicion = archivo.workshop ?? archivo.taller?.workshop ?? archivo.exposicion?.workshop;
  return edicion?.estado === true;
}

function puedeVerPrivado(archivo: Archivo, usuario: UsuarioAutenticado | undefined): boolean {
  if (puedeVerPrivadas(usuario)) return true;
  const asignado = archivo.taller?.fkTallerista ?? archivo.exposicion?.fkExpositor ?? null;
  return !!usuario && asignado !== null && asignado === usuario.id;
}
