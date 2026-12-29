import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import {
  Archivo, BloqueGaleria, LIMITES_SUBIDA, MAXIMO_FOTOS_GALERIA, NOMBRES_BLOQUE_GALERIA, avisoDeTipos,
  esTipoAdmitido, excesoDePeso, otroBloque,
} from '../modelos';
import { API, Sobre, borrar, mensajeDeError, pedir } from './api';
import { ArchivosPendientes, Borrador } from './borrador';
import { Workshops } from './workshops';

/** Una foto elegida para la galería y todavía sin subir. */
export interface FotoPorSubir {
  /** Identificador local, para quitarla de la lista antes de guardar. */
  id: number;
  archivo: File;
  /** Dirección local (`blob:`) para enseñarla antes de que exista en el servidor. */
  url: string;
}

/** `7:talleres`: un bloque de la galería de una edición. */
type ClaveBloque = string;

function claveBloque(edicion: number, bloque: BloqueGaleria): ClaveBloque {
  return `${edicion}:${bloque}`;
}

function desglosar(clave: ClaveBloque): { edicion: number; bloque: BloqueGaleria } {
  const [edicion, bloque] = clave.split(':');
  return { edicion: Number(edicion), bloque: bloque as BloqueGaleria };
}

/**
 * Fotos de la galería de una edición, contra la API.
 *
 * Viven en `archivos` con `enGaleria`, igual que el repositorio: comparten
 * subida, borrado y servidor de ficheros. Esa marca las mantiene fuera del
 * repositorio, y `bloqueGaleria` dice en cuál de los dos bloques se ven: el
 * evento principal o los talleres.
 *
 * Subir, borrar, reordenar y pasar una foto al otro bloque esperan a «Guardar
 * cambios», como el resto del modo edición. Cada cosa suma a la barra,
 * «Descartar» lo deshace todo, y los borrados se confirman antes de guardar,
 * porque no tienen vuelta atrás. Lo pendiente se guarda por edición: si se sale
 * de la galería sin guardar, sigue en la barra.
 *
 * Va en la fase 1, como los documentos: si el mismo guardado elimina la
 * edición, lo pendiente de su galería ya no tiene dónde ir y se olvida.
 */
@Injectable({ providedIn: 'root' })
export class Galeria {
  private readonly http = inject(HttpClient);
  private readonly workshops = inject(Workshops);
  private readonly borrador = inject(Borrador);

  /**
   * Lo confirmado por el servidor, por edición: las fotos de los dos bloques,
   * cada bloque en su orden (la primera de cada uno se ve primero).
   */
  private readonly _guardadas = signal<ReadonlyMap<number, Archivo[]>>(new Map());
  /** Fotos guardadas que el botón pasó al otro bloque, sin guardar: id → bloque de destino. */
  private readonly _movidas = signal<ReadonlyMap<number, ReadonlyMap<number, BloqueGaleria>>>(new Map());
  /** Ids de las fotos de un bloque en el orden de pantalla, de los bloques que se reordenaron sin guardar. */
  private readonly _ordenes = signal<ReadonlyMap<ClaveBloque, number[]>>(new Map());
  /** Edición que enseña la página. */
  private readonly _edicion = signal<number | null>(null);
  private readonly _cargando = signal(false);

  /**
   * Las nuevas se suben de la última a la primera: cada subida va al principio
   * de su bloque, así que quedan en el orden en que se veían.
   */
  private readonly pendientes = new ArchivosPendientes<ClaveBloque, FotoPorSubir>(this.borrador, {
    prefijo: 'foto',
    vigente: (clave) => this.vigente(desglosar(clave).edicion),
    eliminar: async (clave, foto) => {
      const { edicion } = desglosar(clave);
      await borrar(this.http.delete(`${API}/archivos/${foto.id}`));
      this.cambiarGuardadas(edicion, (lista) => lista.filter((f) => f.id !== foto.id));
      this.olvidarMovida(edicion, foto.id);
    },
    subir: async (clave, nueva) => {
      const { edicion, bloque } = desglosar(clave);
      const subida = await this.enviar(nueva.archivo, edicion, bloque);
      this.cambiarGuardadas(edicion, (lista) => [subida, ...lista]);
    },
    aviso: (nombres) => ({
      titulo: nombres.length === 1
        ? '¿Eliminar una foto de la galería?'
        : `¿Eliminar ${nombres.length} fotos de la galería?`,
      mensaje: 'Se borrarán de la galería y del servidor. No se puede deshacer.',
      elementos: nombres,
      confirmar: 'Eliminar',
    }),
    soltar: (nueva) => URL.revokeObjectURL(nueva.url),
    subirAlReves: true,
  });

  constructor() {
    // Después de `pendientes` (misma fase): cambiar de bloque y ordenar se
    // envían cuando ya se borraron y se subieron las fotos, con la lista que
    // queda en el servidor.
    this.borrador.registrar({
      base: () => ({
        ...this.retratoDeMovidas((foto) => foto.bloqueGaleria ?? 'evento'),
        ...this.retratoDelOrden((edicion, bloque) => this.sinOrdenPendiente(edicion, bloque)),
      }),
      actual: () => ({
        ...this.retratoDeMovidas((foto, edicion) => this.bloqueDe(edicion, foto)),
        ...this.retratoDelOrden((edicion, bloque) => this.enOrden(edicion, bloque)),
      }),
      persistir: () => this.guardarMovidasYOrdenes(),
      descartar: () => {
        this._movidas.set(new Map());
        this._ordenes.set(new Map());
      },
      fase: 1,
    });
  }

  readonly cargando = this._cargando.asReadonly();

  /** Las fotos guardadas de la edición de la página: las de este bloque, en el orden de pantalla. */
  fotos(bloque: BloqueGaleria): Archivo[] {
    const edicion = this._edicion();
    return edicion === null ? [] : this.enOrden(edicion, bloque);
  }

  /**
   * Pide las fotos de la edición. Con un orden o un cambio de bloque pendiente
   * se queda con las que ya tenía: pedirlas otra vez cambiaría la lista sobre
   * la que se hicieron.
   */
  async cargar(workshopId: number): Promise<void> {
    if (this._edicion() === workshopId) return;
    this._edicion.set(workshopId);
    if (this.tienePendientes(workshopId)) return;

    this._cargando.set(true);
    try {
      const fotos = await pedir(
        this.http.get<Sobre<Archivo[]>>(`${API}/archivos`, {
          params: { workshopId, galeria: 'true' },
        }),
      );
      this._guardadas.update((todas) => new Map(todas).set(workshopId, fotos));
    } catch (error) {
      // Sin esto, un fallo dejaría la edición marcada como cargada y la
      // galería vacía para siempre hasta recargar la página.
      this._edicion.set(null);
      throw error;
    } finally {
      this._cargando.set(false);
    }
  }

  // ─── Lectura ──────────────────────────────────────────────────────────

  /** Las fotos elegidas para este bloque y aún sin subir. */
  porSubir(workshopId: number, bloque: BloqueGaleria): FotoPorSubir[] {
    return this.pendientes.porSubir(claveBloque(workshopId, bloque));
  }

  /** Las fotos guardadas de este bloque que se borrarán al guardar. */
  marcadas(workshopId: number, bloque: BloqueGaleria): ReadonlyMap<number, Archivo> {
    return this.pendientes.marcadas(claveBloque(workshopId, bloque));
  }

  /** ¿Esta foto guardada se pasará al otro bloque al guardar? */
  estaMovida(workshopId: number, foto: Archivo): boolean {
    return this._movidas().get(workshopId)?.has(foto.id) ?? false;
  }

  /** Cuántas fotos tendrá el bloque al guardar: sin las marcadas y con las que están por subir. */
  total(workshopId: number, bloque: BloqueGaleria): number {
    return this.enOrden(workshopId, bloque).length - this.marcadas(workshopId, bloque).size +
      this.porSubir(workshopId, bloque).length;
  }

  // ─── Cambios en pantalla ──────────────────────────────────────────────

  /**
   * «Subir Fotos» de un bloque: las elegidas quedan pendientes, sin subir.
   * Menos las que no son png, jpg ni jpeg (`EXTENSIONES_SUBIDA.galeria`: el
   * `accept` del selector deja elegir otra cosa), las que pasan de lo que puede
   * pesar una foto (`LIMITES_SUBIDA.imagen`) y las que ya no caben en el bloque
   * (`MAXIMO_FOTOS_GALERIA`): la API las rechazaría al guardar, con lo anterior
   * ya guardado. Devuelve el aviso para quien las eligió, o `null` si entraron
   * todas.
   */
  agregar(workshopId: number, bloque: BloqueGaleria, archivos: File[]): string | null {
    const avisos: string[] = [];
    const noAdmitidas: string[] = [];
    let libres = MAXIMO_FOTOS_GALERIA - this.total(workshopId, bloque);
    let sobrantes = 0;
    const nuevas = archivos
      .filter((archivo) => {
        if (!esTipoAdmitido(archivo.name, 'galeria')) {
          noAdmitidas.push(archivo.name);
          return false;
        }
        const exceso = excesoDePeso(archivo.name, archivo.size, LIMITES_SUBIDA.imagen);
        if (exceso) {
          avisos.push(`${exceso}: no se agregó`);
          return false;
        }
        if (libres <= 0) {
          sobrantes++;
          return false;
        }
        libres--;
        return true;
      })
      .map((archivo) => ({ id: this.pendientes.nuevoId(), archivo, url: URL.createObjectURL(archivo) }));
    this.pendientes.agregar(claveBloque(workshopId, bloque), nuevas);
    if (sobrantes) {
      avisos.push(
        `El bloque «${NOMBRES_BLOQUE_GALERIA[bloque]}» admite como mucho ${MAXIMO_FOTOS_GALERIA} fotos: ` +
          (sobrantes === 1 ? 'no se agregó 1 foto' : `no se agregaron ${sobrantes} fotos`),
      );
    }
    if (noAdmitidas.length) avisos.unshift(avisoDeTipos(noAdmitidas, 'galeria'));
    return avisos.length ? avisos.join(' · ') : null;
  }

  /** La papelera de una foto por subir: deja de estar pendiente. */
  quitarPorSubir(workshopId: number, bloque: BloqueGaleria, fotoId: number): void {
    this.pendientes.quitarPorSubir(claveBloque(workshopId, bloque), fotoId);
  }

  /** La papelera de una foto guardada: la marca para borrar al guardar, o la desmarca. */
  alternarEliminacion(workshopId: number, foto: Archivo): void {
    this.pendientes.alternar(claveBloque(workshopId, this.bloqueDe(workshopId, foto)), foto);
  }

  /**
   * El botón que pasa una foto guardada al otro bloque; pulsado otra vez, la
   * devuelve. Se aplica al guardar. Devuelve el aviso si en el otro bloque ya no
   * cabe, o `null` si se movió.
   */
  mover(workshopId: number, foto: Archivo): string | null {
    const destino = otroBloque(this.bloqueDe(workshopId, foto));
    if (this.total(workshopId, destino) >= MAXIMO_FOTOS_GALERIA) {
      return `El bloque «${NOMBRES_BLOQUE_GALERIA[destino]}» ya tiene ${MAXIMO_FOTOS_GALERIA} fotos, ` +
        'el máximo: quita alguna antes de pasar otra.';
    }
    this._movidas.update((todas) => {
      const movidas = new Map(todas.get(workshopId) ?? []);
      if (destino === foto.bloqueGaleria) movidas.delete(foto.id);
      else movidas.set(foto.id, destino);
      const copia = new Map(todas);
      if (movidas.size) copia.set(workshopId, movidas);
      else copia.delete(workshopId);
      return copia;
    });
    return null;
  }

  /**
   * La manija: `ids` son todas las fotos guardadas del bloque, ya en el orden
   * nuevo. Si vuelve a ser el de antes, deja de contar como cambio.
   */
  reordenar(workshopId: number, bloque: BloqueGaleria, ids: number[]): void {
    const antes = this.sinOrdenPendiente(workshopId, bloque);
    const igual = ids.length === antes.length && ids.every((id, i) => antes[i].id === id);
    const clave = claveBloque(workshopId, bloque);
    this._ordenes.update((todos) => {
      const copia = new Map(todos);
      if (igual) copia.delete(clave);
      else copia.set(clave, ids);
      return copia;
    });
  }

  // ─── Bloques y orden ──────────────────────────────────────────────────

  /** El bloque en que se ve una foto guardada: el de destino si se movió sin guardar. */
  private bloqueDe(edicion: number, foto: Archivo): BloqueGaleria {
    return this._movidas().get(edicion)?.get(foto.id) ?? foto.bloqueGaleria ?? 'evento';
  }

  /**
   * Las guardadas de un bloque como quedarán después de moverlas y antes de
   * reordenarlas: las que llegan de otro bloque primero, que es donde las pone
   * la API, y después las suyas, en su orden.
   */
  private sinOrdenPendiente(edicion: number, bloque: BloqueGaleria): Archivo[] {
    const delBloque = (this._guardadas().get(edicion) ?? []).filter((f) => this.bloqueDe(edicion, f) === bloque);
    return [
      ...delBloque.filter((f) => f.bloqueGaleria !== bloque),
      ...delBloque.filter((f) => f.bloqueGaleria === bloque),
    ];
  }

  /**
   * Las guardadas de un bloque en el orden de pantalla. Las que no figuran en el
   * orden pendiente —recién subidas o llegadas de otro bloque— van primero, que
   * es donde las pone la API.
   */
  private enOrden(edicion: number, bloque: BloqueGaleria): Archivo[] {
    const fotos = this.sinOrdenPendiente(edicion, bloque);
    const orden = this._ordenes().get(claveBloque(edicion, bloque));
    if (!orden) return fotos;
    const posicion = new Map(orden.map((id, i) => [id, i]));
    return [
      ...fotos.filter((f) => !posicion.has(f.id)),
      ...fotos.filter((f) => posicion.has(f.id)).sort((a, b) => posicion.get(a.id)! - posicion.get(b.id)!),
    ];
  }

  /** Un campo por foto movida: su bloque. */
  private retratoDeMovidas(bloque: (foto: Archivo, edicion: number) => BloqueGaleria): Record<string, string> {
    const retrato: Record<string, string> = {};
    for (const [edicion, movidas] of this._movidas()) {
      if (!this.vigente(edicion)) continue;
      for (const foto of this._guardadas().get(edicion) ?? []) {
        if (movidas.has(foto.id)) retrato[`foto-bloque:${edicion}:${foto.id}`] = bloque(foto, edicion);
      }
    }
    return retrato;
  }

  /** Un campo por foto de cada bloque con un orden pendiente: su lugar. */
  private retratoDelOrden(lista: (edicion: number, bloque: BloqueGaleria) => Archivo[]): Record<string, string> {
    const retrato: Record<string, string> = {};
    for (const clave of this._ordenes().keys()) {
      const { edicion, bloque } = desglosar(clave);
      if (!this.vigente(edicion)) continue;
      lista(edicion, bloque).forEach((foto, lugar) => (retrato[`foto-orden:${clave}:${foto.id}`] = String(lugar)));
    }
    return retrato;
  }

  /**
   * Primero los cambios de bloque, uno por foto; después el orden de cada
   * bloque reordenado, que viaja entero, con todas sus fotos, como el de las
   * ediciones.
   */
  private async guardarMovidasYOrdenes(): Promise<void> {
    for (const [edicion, movidas] of this._movidas()) {
      for (const [id, destino] of movidas) {
        const foto = (this._guardadas().get(edicion) ?? []).find((f) => f.id === id);
        if (this.vigente(edicion) && foto && foto.bloqueGaleria !== destino) {
          let movida: Pick<Archivo, 'id' | 'bloqueGaleria' | 'ordenGaleria'>;
          try {
            movida = await pedir(this.http.patch<Sobre<Pick<Archivo, 'id' | 'bloqueGaleria' | 'ordenGaleria'>>>(
              `${API}/archivos/${id}/bloque`, { bloque: destino },
            ));
          } catch (error) {
            throw new Error(`No se pudo pasar una foto a «${NOMBRES_BLOQUE_GALERIA[destino]}»: ${mensajeDeError(error, 'error desconocido')}`);
          }
          // Al principio del nuevo bloque, como la deja la API.
          this.cambiarGuardadas(edicion, (lista) => [
            { ...foto, ...movida }, ...lista.filter((f) => f.id !== id),
          ]);
        }
        this.olvidarMovida(edicion, id);
      }
    }

    for (const clave of this._ordenes().keys()) {
      const { edicion, bloque } = desglosar(clave);
      const lista = this.enOrden(edicion, bloque);
      const antes = this.sinOrdenPendiente(edicion, bloque);
      const igual = lista.every((foto, i) => antes[i]?.id === foto.id);
      if (this.vigente(edicion) && lista.length && !igual) {
        try {
          await pedir(this.http.patch<Sobre<Pick<Archivo, 'id' | 'ordenGaleria'>[]>>(
            `${API}/archivos/galeria/${edicion}/orden`, { bloque, ids: lista.map((foto) => foto.id) },
          ));
        } catch (error) {
          throw new Error(`No se pudo guardar el orden de «${NOMBRES_BLOQUE_GALERIA[bloque]}»: ${mensajeDeError(error, 'error desconocido')}`);
        }
        this.cambiarGuardadas(edicion, (todas) => [
          ...lista, ...todas.filter((f) => f.bloqueGaleria !== bloque),
        ]);
      }
      this._ordenes.update((todos) => {
        const copia = new Map(todos);
        copia.delete(clave);
        return copia;
      });
    }
  }

  private tienePendientes(edicion: number): boolean {
    return this._movidas().has(edicion) ||
      [...this._ordenes().keys()].some((clave) => desglosar(clave).edicion === edicion);
  }

  private olvidarMovida(edicion: number, id: number): void {
    if (!this._movidas().get(edicion)?.has(id)) return;
    this._movidas.update((todas) => {
      const movidas = new Map(todas.get(edicion));
      movidas.delete(id);
      const copia = new Map(todas);
      if (movidas.size) copia.set(edicion, movidas);
      else copia.delete(edicion);
      return copia;
    });
  }

  private vigente(edicion: number): boolean {
    return this.workshops.existeEnPantalla('ediciones', edicion);
  }

  /** Cambia lo confirmado de una edición, si ya se había pedido. */
  private cambiarGuardadas(edicion: number, cambio: (lista: Archivo[]) => Archivo[]): void {
    const lista = this._guardadas().get(edicion);
    if (lista) this._guardadas.update((todas) => new Map(todas).set(edicion, cambio(lista)));
  }

  private enviar(foto: File, workshopId: number, bloque: BloqueGaleria): Promise<Archivo> {
    const formulario = new FormData();
    formulario.append('archivo', foto);
    formulario.append('fkWorkshop', String(workshopId));
    formulario.append('enGaleria', 'true');
    formulario.append('bloqueGaleria', bloque);
    return pedir(this.http.post<Sobre<Archivo>>(`${API}/archivos`, formulario));
  }
}

/** Dirección con la que se enseña una foto. No cuenta una descarga, a diferencia de `/descargar`. */
export function urlFoto(id: number): string {
  return `${API}/archivos/${id}/miniatura`;
}
