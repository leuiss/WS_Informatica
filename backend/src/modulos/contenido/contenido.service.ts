import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Contenido } from './entidades/contenido.entidad';
import { stat } from 'node:fs/promises';
import { borrarMediosSinUso, rutaDeMedio } from '../../common/almacenamiento';
import { LIMITES_SUBIDA, excesoDePeso } from '../../common/limites-subida';
import { PATRON_RUTA_MEDIO } from '../../common/validadores/medio';
import { Accion, rolPuede } from '../../common/enums/accion.enum';
import { UsuarioAutenticado } from '../../common/decoradores/usuario-actual.decorador';
import { MAXIMOS_CONTENIDO, largoDeTexto } from './maximos';
import { CLAVE_AUSPICIADORES, errorDeAuspiciadores, leerAuspiciadores } from './auspiciadores';

/** Prefijo de las claves que guardan la ruta de un medio global. */
const PREFIJO_MEDIO = 'medio.';

/**
 * Qué fila de la Tabla RBAC v13 exige cambiar una clave. El pie (`pie.*`) y los
 * logos del panel (`marca.*`, con su imagen en `medio.marca.*`) son la
 * «Información / logos del header y footer»; todo lo demás, la página de inicio.
 */
function accionDe(clave: string): Accion {
  const sinMedio = clave.startsWith(PREFIJO_MEDIO) ? clave.slice(PREFIJO_MEDIO.length) : clave;
  return /^(pie|marca)\./.test(sinMedio)
    ? Accion.ENCABEZADO_PIE_MODIFICAR
    : Accion.PAGINA_PRINCIPAL_MODIFICAR;
}

/**
 * Contenido editable de toda la plataforma (clave → valor).
 *
 * Solo guarda lo que se cambió: los valores de fábrica viven en el frontend.
 * Un valor `null` significa «volver al de fábrica».
 */
@Injectable()
export class ContenidoService {
  constructor(
    @InjectRepository(Contenido)
    private readonly repositorio: Repository<Contenido>,
  ) {}

  async listar(): Promise<Record<string, string | null>> {
    const filas = await this.repositorio.find();
    return Object.fromEntries(filas.map((f) => [f.clave, f.valor]));
  }

  /** Guardado centralizado: recibe todos los cambios de una vez. */
  async guardarLote(
    cambios: Record<string, string | null>,
    usuario: UsuarioAutenticado,
  ): Promise<Record<string, string | null>> {
    const claves = Object.keys(cambios ?? {});
    const invalida = claves.find(
      (clave) => !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(clave) ||
        (cambios[clave] !== null && typeof cambios[clave] !== 'string') ||
        // Un medio global es la ruta de un medio subido: es lo que decide qué
        // fichero se borra al sustituirlo, y lo que pinta el `<img>` del inicio.
        (clave.startsWith(PREFIJO_MEDIO) && cambios[clave] !== null &&
          !PATRON_RUTA_MEDIO.test(cambios[clave] as string)),
    );
    if (invalida !== undefined) {
      throw new BadRequestException(`Clave o valor de contenido no válido: «${invalida}»`);
    }

    // El frontend no deja escribir más; esto frena a quien llame a la API.
    const larga = claves.find((clave) => {
      const valor = cambios[clave];
      return typeof valor === 'string' && clave in MAXIMOS_CONTENIDO &&
        largoDeTexto(valor) > MAXIMOS_CONTENIDO[clave];
    });
    if (larga !== undefined) {
      throw new BadRequestException(
        `«${larga}» admite como mucho ${MAXIMOS_CONTENIDO[larga]} caracteres`,
      );
    }

    // La lista del carrusel de auspiciadores: su forma y el formato de cada logo.
    const auspiciadores = cambios[CLAVE_AUSPICIADORES];
    if (typeof auspiciadores === 'string') {
      const anterior = await this.repositorio.findOne({ where: { clave: CLAVE_AUSPICIADORES } });
      const error = errorDeAuspiciadores(auspiciadores, anterior?.valor ?? null);
      if (error) throw new BadRequestException(error);
    }

    // Un logo pesa como mucho 500 KB, sea cual sea su formato: los del panel y
    // los del carrusel de auspiciadores. Al subirlo no se sabía adónde iba (una
    // foto puede pesar más): se sabe ahora.
    const logos = [
      ...claves.filter((c) => /^medio\.marca\.[a-z0-9-]+\.logo$/.test(c)).map((c) => cambios[c]),
      ...leerAuspiciadores(auspiciadores).subidos.map((s) => s.ruta),
    ];
    for (const logo of logos) {
      const ruta = rutaDeMedio(logo);
      const bytes = ruta ? await stat(ruta).then((s) => s.size, () => null) : null;
      const exceso = bytes === null ? null : excesoDePeso('El logo', bytes, LIMITES_SUBIDA.logo);
      if (exceso) throw new BadRequestException(exceso);
    }

    // Todo o nada: con una sola clave que no le corresponde, no se guarda ninguna.
    const ajena = claves.find((clave) => !rolPuede(usuario.rol, accionDe(clave)));
    if (ajena !== undefined) {
      throw new ForbiddenException(`No tienes permiso para cambiar «${ajena}»`);
    }

    const existentes = await this.repositorio.find();
    const porClave = new Map(existentes.map((f) => [f.clave, f]));
    const mediosSustituidos: (string | null)[] = [];

    const aGuardar = claves.map((clave) => {
      const fila = porClave.get(clave);
      if (fila) {
        // Un medio global reemplazado (la portada, un logo) quizá ya no lo usa nadie.
        if (clave.startsWith(PREFIJO_MEDIO) && fila.valor !== cambios[clave]) {
          mediosSustituidos.push(fila.valor);
        }
        // Lo mismo, los logos subidos que dejan el carrusel de auspiciadores.
        if (clave === CLAVE_AUSPICIADORES) {
          const siguen = new Set(leerAuspiciadores(cambios[clave]).subidos.map((s) => s.ruta));
          mediosSustituidos.push(
            ...leerAuspiciadores(fila.valor).subidos.map((s) => s.ruta).filter((r) => !siguen.has(r)),
          );
        }
        fila.valor = cambios[clave];
        return fila;
      }
      return this.repositorio.create({
        clave,
        valor: cambios[clave],
        // La primera parte de la clave agrupa: `inicio.titulo` → `inicio`,
        // `medio.inicio.portada` → `medio`.
        seccion: clave.split('.')[0],
      });
    });

    await this.repositorio.save(aGuardar);
    // Después de guardar: si el guardado fallara, el archivo anterior seguiría en uso.
    await borrarMediosSinUso(this.repositorio.manager, mediosSustituidos);
    return this.listar();
  }
}
