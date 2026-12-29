import { Injectable, inject } from '@angular/core';
import {
  Archivo, LIMITES_SUBIDA, MAXIMO_DOCUMENTOS_ACTIVIDAD, avisoDeTipos, claveDeNombre, esTipoAdmitido, excesoDePeso,
  tipoDeSubida,
} from '../modelos';
import { ArchivosPendientes, Borrador } from './borrador';
import { TipoActividad, Workshops } from './workshops';

/** Un archivo elegido para adjuntar a una actividad y todavía sin subir. */
export interface DocumentoPorSubir {
  /** Identificador local, para quitarlo de la lista antes de guardar. */
  id: number;
  archivo: File;
}

/** `talleres:7` → la lista y el id de la actividad. */
function clave(tipo: TipoActividad, id: number): string {
  return `${tipo}:${id}`;
}

function desglosar(clave: string): { tipo: TipoActividad; id: number } {
  const [tipo, id] = clave.split(':');
  return { tipo: tipo as TipoActividad, id: Number(id) };
}

/**
 * Documentos adjuntos de talleres y exposiciones, en el guardado centralizado.
 *
 * Subir y quitar no van a la API en el momento: «Subir Documentos» deja los
 * archivos elegidos pendientes y la «X» marca para borrar. Cada uno suma un
 * cambio a la barra, «Descartar» lo deshace todo y solo «Guardar cambios» los
 * aplica, después de confirmar en una ventana los que se borran, que no tiene
 * vuelta atrás. Lo pendiente vive aquí y no en la página: si se sale de ella
 * sin guardar, sigue en la barra.
 *
 * Va en la fase 1, como los medios: si el mismo guardado quita el taller o la
 * exposición, sus documentos pendientes ya no tienen dónde ir y se olvidan.
 */
@Injectable({ providedIn: 'root' })
export class Documentos {
  private readonly workshops = inject(Workshops);

  private readonly pendientes = new ArchivosPendientes<string, DocumentoPorSubir>(inject(Borrador), {
    prefijo: 'documento',
    vigente: (c) => {
      const { tipo, id } = desglosar(c);
      return this.workshops.existeEnPantalla(tipo, id);
    },
    eliminar: (c, documento) => {
      const { tipo, id } = desglosar(c);
      return this.workshops.eliminarDocumento(tipo, id, documento.id);
    },
    subir: async (c, nuevo) => {
      const { tipo, id } = desglosar(c);
      await this.workshops.subirDocumento(tipo, id, nuevo.archivo);
    },
    aviso: (nombres) => ({
      titulo: nombres.length === 1 ? `¿Eliminar «${nombres[0]}»?` : `¿Eliminar ${nombres.length} documentos?`,
      mensaje: 'Se borrarán de su taller o exposición, del repositorio y del servidor. No se puede deshacer.',
      elementos: nombres.length > 1 ? nombres : undefined,
      confirmar: 'Eliminar',
    }),
  });

  // ─── Lectura ──────────────────────────────────────────────────────────

  /** Los archivos elegidos para esta actividad y aún sin subir. */
  porSubir(tipo: TipoActividad, id: number): DocumentoPorSubir[] {
    return this.pendientes.porSubir(clave(tipo, id));
  }

  /** Los documentos guardados que se siguen viendo: sin los marcados para borrar. */
  visibles(tipo: TipoActividad, id: number, guardados: Archivo[]): Archivo[] {
    const quitar = this.pendientes.marcadas(clave(tipo, id));
    return guardados.filter((d) => !quitar.has(d.id));
  }

  // ─── Cambios en pantalla ──────────────────────────────────────────────

  /**
   * «Subir Documentos»: los archivos elegidos quedan pendientes, sin subir.
   *
   * Menos los que repiten el nombre de uno que ya está en la lista, guardado o
   * por subir: la API rechaza dos documentos con el mismo nombre en una
   * actividad, y así no se espera a «Guardar cambios» para saberlo. Uno
   * marcado para borrar ya no cuenta: se borra antes de subir, y así se
   * reemplaza un documento. Tampoco entran los de un tipo que la API no admite
   * (`EXTENSIONES_SUBIDA`) ni los que pasan del límite de su tipo
   * (`LIMITES_SUBIDA`): los rechazaría al guardar, con lo anterior ya guardado.
   * Devuelve el aviso para quien los eligió, o `null` si entraron todos.
   */
  agregar(tipo: TipoActividad, id: number, archivos: File[], guardados: Archivo[]): string | null {
    const visibles = this.visibles(tipo, id, guardados);
    const pendientes = this.porSubir(tipo, id);
    const ocupados = new Set([
      ...visibles.map((d) => claveDeNombre(`${d.nombre}.${d.extension}`)),
      ...pendientes.map((d) => claveDeNombre(d.archivo.name)),
    ]);
    let libres = MAXIMO_DOCUMENTOS_ACTIVIDAD - visibles.length - pendientes.length;
    const nuevos: DocumentoPorSubir[] = [];
    const noAdmitidos: string[] = [];
    const repetidos: string[] = [];
    const pesados: string[] = [];
    const sobrantes: string[] = [];
    for (const archivo of archivos) {
      if (!esTipoAdmitido(archivo.name, 'documento')) {
        noAdmitidos.push(archivo.name);
        continue;
      }
      const exceso = excesoDePeso(archivo.name, archivo.size, LIMITES_SUBIDA[tipoDeSubida(archivo.name)]);
      if (exceso) {
        pesados.push(exceso);
        continue;
      }
      const nombre = claveDeNombre(archivo.name);
      if (ocupados.has(nombre)) {
        repetidos.push(archivo.name);
        continue;
      }
      if (libres <= 0) {
        sobrantes.push(archivo.name);
        continue;
      }
      libres--;
      ocupados.add(nombre);
      nuevos.push({ id: this.pendientes.nuevoId(), archivo });
    }

    this.pendientes.agregar(clave(tipo, id), nuevos);
    const avisos = [
      ...(noAdmitidos.length ? [avisoDeTipos(noAdmitidos, 'documento')] : []),
      ...pesados.map((exceso) => `${exceso}: no se agregó`),
    ];
    if (repetidos.length) {
      avisos.push(repetidos.length === 1
        ? `«${repetidos[0]}» no se agregó: ya hay un documento con ese nombre`
        : `No se agregaron ${repetidos.length} archivos porque ya hay documentos con esos nombres: ` +
            repetidos.map((nombre) => `«${nombre}»`).join(', '));
    }
    if (sobrantes.length) {
      avisos.push(
        `Caben como mucho ${MAXIMO_DOCUMENTOS_ACTIVIDAD} documentos: no se agregó ` +
          sobrantes.map((nombre) => `«${nombre}»`).join(', '),
      );
    }
    return avisos.length ? avisos.join(' · ') : null;
  }

  /** La «X» de un archivo por subir: deja de estar pendiente. */
  quitarPorSubir(tipo: TipoActividad, id: number, documentoId: number): void {
    this.pendientes.quitarPorSubir(clave(tipo, id), documentoId);
  }

  /** La «X» de un documento guardado: se borrará al guardar. */
  quitarGuardado(tipo: TipoActividad, id: number, documento: Archivo): void {
    this.pendientes.marcar(clave(tipo, id), documento);
  }
}
