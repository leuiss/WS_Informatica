import { rm } from 'node:fs/promises';
import { basename, join, parse, resolve } from 'node:path';
import { EntityManager, FindOptionsWhere } from 'typeorm';
import { CLAVE_AUSPICIADORES } from '../modulos/contenido/auspiciadores';
import { Archivo } from '../modulos/archivos/entidades/archivo.entidad';
import { ArchivoEquipo } from '../modulos/organizacion/entidades/archivo-equipo.entidad';
import { ANCHOS_MEDIO } from './validadores/medio';

/**
 * Ficheros en disco que acompañan a las filas de la base de datos.
 *
 * Los borrados en cascada eliminan filas, pero PostgreSQL no puede tocar el
 * disco: quien borra una edición, un taller o una exposición tiene que
 * recoger antes las rutas de sus documentos y medios, y borrarlas después.
 */

export function directorioArchivos(): string {
  return resolve(process.env.ARCHIVOS_DIRECTORIO || './almacenamiento');
}

export function directorioMedios(): string {
  return join(directorioArchivos(), 'medios');
}

/**
 * Los archivos de los equipos de la organización previa, aparte: no los sirve
 * la ruta del repositorio, y así tampoco se confunden en el disco.
 */
export function directorioArchivosEquipo(): string {
  return join(directorioArchivos(), 'equipos');
}

export function directorioMiniaturas(): string {
  return join(directorioArchivos(), 'miniaturas');
}

export function rutaDeMiniatura(ruta: string): string {
  return join(directorioMiniaturas(), `${parse(basename(ruta)).name}.webp`);
}

/** Las versiones reducidas de los medios (`?ancho=`), que la API hace la primera vez que se piden. */
export function directorioMediosReducidos(): string {
  return join(directorioArchivos(), 'medios-reducidos');
}

export function rutaDeMedioReducido(nombre: string, ancho: number): string {
  return join(directorioMediosReducidos(), `${parse(basename(nombre)).name}-${ancho}.webp`);
}

/**
 * Ruta en disco de un medio a partir de la referencia guardada en la base
 * (`/medios/<nombre>`). `null` para cualquier otra cosa, como un medio de
 * fábrica. `basename` impide que una referencia manipulada salga del directorio.
 */
export function rutaDeMedio(referencia: string | null | undefined): string | null {
  if (!referencia?.startsWith('/medios/')) return null;
  return join(directorioMedios(), basename(referencia));
}

/** Borra los ficheros indicados; los que ya no existen se ignoran. */
export async function borrarFicheros(rutas: (string | null | undefined)[]): Promise<void> {
  const ficheros = rutas.filter((ruta): ruta is string => !!ruta);
  await Promise.all(
    [...ficheros, ...ficheros.map(rutaDeMiniatura)].map((ruta) => rm(ruta, { force: true })),
  );
}

export async function rutasDeArchivos(
  manager: EntityManager,
  donde: FindOptionsWhere<Archivo> | FindOptionsWhere<Archivo>[],
): Promise<string[]> {
  const archivos = await manager.find(Archivo, { select: { id: true, path: true }, where: donde });
  return archivos.map((archivo) => archivo.path);
}

/** Lo mismo para los archivos de los equipos de la organización previa. */
export async function rutasDeArchivosEquipo(
  manager: EntityManager,
  donde: FindOptionsWhere<ArchivoEquipo>,
): Promise<string[]> {
  const archivos = await manager.find(ArchivoEquipo, { select: { id: true, path: true }, where: donde });
  return archivos.map((archivo) => archivo.path);
}

/**
 * Todas las columnas que guardan la referencia de un medio, y los logos
 * subidos de la lista de auspiciadores (`$2`), que es JSON. El `CASE` asegura
 * que solo esa fila se lee como JSON: las demás guardan texto, y PostgreSQL no
 * promete evaluar antes la otra mitad de un `AND`.
 */
const MEDIO_EN_USO = `
  SELECT 1 FROM "workshops" WHERE "imagen" = $1
  UNION ALL SELECT 1 FROM "exposiciones" WHERE "img_expositor_1" = $1 OR "img_expositor_2" = $1
  UNION ALL SELECT 1 FROM "talleres" WHERE "img_tallerista_1" = $1 OR "img_tallerista_2" = $1
  UNION ALL SELECT 1 FROM "contenidos" WHERE "valor" = $1
  UNION ALL SELECT 1 FROM "contenidos" WHERE CASE WHEN "clave" = $2
    THEN ("valor"::jsonb -> 'subidos') @> jsonb_build_array(jsonb_build_object('ruta', $1::text))
    ELSE false END
  LIMIT 1`;

/**
 * Borra los medios sustituidos o quitados, salvo los que alguien siga usando.
 *
 * Se llama después de guardar la referencia nueva. Nada impide que dos filas
 * apunten al mismo archivo —basta copiar la ruta en una petición—, y sin esta
 * comprobación soltar una portada copiada borraba la de otra edición.
 */
export async function borrarMediosSinUso(
  manager: EntityManager,
  referencias: (string | null | undefined)[],
): Promise<number> {
  const unicas = [...new Set(referencias.filter((r): r is string => rutaDeMedio(r) !== null))];
  let borrados = 0;
  for (const referencia of unicas) {
    const enUso = await manager.query(MEDIO_EN_USO, [referencia, CLAVE_AUSPICIADORES]);
    if (enUso.length) continue;
    const ruta = rutaDeMedio(referencia)!;
    // Con sus versiones reducidas: sin el original ya no se piden.
    await Promise.all([ruta, ...ANCHOS_MEDIO.map((ancho) => rutaDeMedioReducido(ruta, ancho))]
      .map((fichero) => rm(fichero, { force: true })));
    borrados++;
  }
  return borrados;
}
