import { Injectable, computed, signal } from '@angular/core';
import { Archivo } from '../modelos';
import { mensajeDeError } from './api';

/**
 * Retrato de un estado editable: una entrada por campo.
 *
 * La clave identifica el campo y el valor es lo que decide si cambió.
 * Todo lo que no deba influir en el recuento se deja fuera del valor
 * (por ejemplo el contenido binario de una imagen, que no cuenta como
 * cambio si el archivo tiene el mismo nombre y peso).
 *
 * Si la clave lleva `#`, lo que va antes es el «grupo»: los campos de una
 * misma entidad comparten grupo, de modo que dar de alta o de baja un
 * expositor entero cuente como un solo cambio y no como uno por campo.
 */
export type Instantanea = () => Record<string, string>;

/** Lo que hay que confirmar antes de guardar, porque no se puede deshacer. */
export interface AvisoAntesDeGuardar {
  titulo: string;
  mensaje: string;
  /** A qué afecta, uno por línea. */
  elementos?: string[];
  /** Texto del botón que confirma. */
  confirmar: string;
}

export interface RegistroBorrador {
  /** Retrato de lo que confirmó el servidor. */
  base: Instantanea;
  /** Retrato de lo que hay en pantalla. */
  actual: Instantanea;
  /** Envía los cambios. Si falla, lanza un `Error` con un mensaje legible. */
  persistir: () => Promise<void>;
  /** Vuelve a lo confirmado por el servidor. */
  descartar: () => void;
  /**
   * Orden de guardado: primero la fase 0. Los medios van en la 1 porque la
   * foto de una tarjeta nueva necesita que la tarjeta exista en el servidor.
   */
  fase?: number;
  /**
   * Campos obligatorios sin completar en lo que se va a enviar. Mientras haya
   * alguno no se guarda nada: la API los rechazaría, y el guardado se quedaría
   * a medias.
   */
  porCompletar?: () => number;
  /**
   * Si lo pendiente incluye algo irreversible (eliminar una edición), qué
   * preguntar antes de guardar. `null` si no hace falta preguntar nada.
   */
  antesDeGuardar?: () => AvisoAntesDeGuardar | null;
}

/** Grupo al que pertenece un campo; sin `#`, cada campo es su propio grupo. */
function grupoDe(clave: string): string {
  const corte = clave.indexOf('#');
  return corte === -1 ? clave : clave.slice(0, corte);
}

/**
 * Campos que difieren entre lo confirmado y lo que hay en pantalla.
 *
 * Un campo presente en ambos cuenta solo si su valor cambió, así que
 * escribir y volver a dejar el texto como estaba no suma nada. Los campos
 * que solo existen en uno de los dos lados son altas o bajas: se cuentan
 * por grupo, para que una entidad nueva sume uno y no uno por campo.
 */
export function contarDiferencias(
  base: Record<string, string>,
  actual: Record<string, string>,
): number {
  let modificados = 0;
  const gruposAltaOBaja = new Set<string>();

  for (const clave of new Set([...Object.keys(base), ...Object.keys(actual)])) {
    const enBase = clave in base;
    const enActual = clave in actual;

    if (enBase && enActual) {
      if (base[clave] !== actual[clave]) modificados++;
    } else {
      gruposAltaOBaja.add(grupoDe(clave));
    }
  }

  return modificados + gruposAltaOBaja.size;
}

/** Convierte una entidad en campos `prefijo#campo`, listos para comparar. */
export function camposDe(prefijo: string, entidad: object): Record<string, string> {
  const salida: Record<string, string> = {};

  for (const [campo, valor] of Object.entries(entidad)) {
    // Listas y objetos anidados (etiquetas…) viajan como un solo campo: son
    // un control en pantalla, no varios.
    salida[`${prefijo}#${campo}`] =
      valor !== null && typeof valor === 'object' ? JSON.stringify(valor) : String(valor ?? '');
  }

  return salida;
}

/** Igual que `camposDe`, para una lista de entidades identificadas por `id`. */
export function camposDeLista(
  nombre: string,
  lista: readonly { id: number }[],
): Record<string, string> {
  return Object.assign({}, ...lista.map((item) => camposDe(`${nombre}.${item.id}`, item)));
}

/**
 * Coordina el guardado centralizado del modo edición.
 *
 * Cada servicio editable se registra con dos retratos —lo confirmado por el
 * servidor y lo que hay en pantalla— y dos acciones: persistir y descartar.
 * La barra de edición llama a `guardar()` o `descartar()` una sola vez y
 * todos los servicios responden.
 *
 * El contador no cuenta pulsaciones: compara los dos retratos, así que solo
 * suman los campos que de verdad quedaron distintos. Es una señal derivada,
 * de modo que se recalcula solo cuando cambia algo en pantalla o llega algo
 * del servidor.
 */
@Injectable({ providedIn: 'root' })
export class Borrador {
  private readonly registrados = signal<RegistroBorrador[]>([]);

  readonly pendientes = computed(() => {
    const registros = this.registrados();
    return contarDiferencias(
      Object.assign({}, ...registros.map((r) => r.base())),
      Object.assign({}, ...registros.map((r) => r.actual())),
    );
  });

  readonly hayCambios = computed(() => this.pendientes() > 0);

  /** Campos obligatorios sin completar, sumando todos los servicios. */
  readonly porCompletar = computed(() =>
    this.registrados().reduce((suma, registro) => suma + (registro.porCompletar?.() ?? 0), 0),
  );

  /** Hay algo que guardar y nada que lo impida. */
  readonly puedeGuardar = computed(() => this.hayCambios() && this.porCompletar() === 0);

  readonly guardando = signal(false);

  /** Motivo del último guardado fallido. */
  readonly aviso = signal('');

  /**
   * Lo que hay que confirmar antes de `guardar()`. Lo pregunta la barra de
   * edición, que es la que puede abrir una ventana: si se cancela, no se
   * guarda nada.
   */
  avisosAntesDeGuardar(): AvisoAntesDeGuardar[] {
    return this.registrados()
      .map((registro) => registro.antesDeGuardar?.() ?? null)
      .filter((aviso): aviso is AvisoAntesDeGuardar => aviso !== null);
  }

  registrar(registro: RegistroBorrador): void {
    this.registrados.update((lista) =>
      [...lista, registro].sort((a, b) => (a.fase ?? 0) - (b.fase ?? 0)),
    );
  }

  /**
   * Guarda servicio por servicio y se detiene en el primer fallo: lo que ya
   * se guardó queda confirmado y lo demás sigue contando como pendiente, con
   * el motivo en `aviso`. Devuelve si se guardó todo.
   */
  async guardar(): Promise<boolean> {
    // La barra ya no deja pulsar «Guardar» en este caso; esto cubre cualquier
    // otra llamada. Todo o nada: ni siquiera se envía lo que está completo.
    const faltan = this.porCompletar();
    if (faltan) {
      this.aviso.set(
        `Faltan ${faltan} campo(s) por completar, resaltados en rojo: no se ha guardado nada.`,
      );
      return false;
    }

    this.guardando.set(true);
    this.aviso.set('');
    try {
      for (const registro of this.registrados()) {
        await registro.persistir();
      }
      return true;
    } catch (error) {
      this.aviso.set(
        error instanceof Error && error.message ? error.message : 'No se pudieron guardar los cambios.',
      );
      return false;
    } finally {
      this.guardando.set(false);
    }
  }

  descartar(): void {
    this.registrados().forEach((registro) => registro.descartar());
    this.aviso.set('');
  }
}

export interface ArchivoPorSubir {
  id: number;
  archivo: File;
}

interface Pendientes<P> {
  subir: P[];
  quitar: ReadonlyMap<number, Archivo>;
}

const SIN_PENDIENTES: Pendientes<never> = { subir: [], quitar: new Map() };

export interface OpcionesPendientes<K, P extends ArchivoPorSubir> {
  prefijo: string;
  vigente: (clave: K) => boolean;
  eliminar: (clave: K, archivo: Archivo) => Promise<void>;
  subir: (clave: K, nuevo: P) => Promise<void>;
  aviso: (nombres: string[]) => AvisoAntesDeGuardar;
  soltar?: (nuevo: P) => void;
  subirAlReves?: boolean;
}

export class ArchivosPendientes<K, P extends ArchivoPorSubir> {
  private readonly pendientes = signal<ReadonlyMap<K, Pendientes<P>>>(new Map());
  private siguienteId = 1;

  constructor(borrador: Borrador, private readonly opciones: OpcionesPendientes<K, P>) {
    const { prefijo } = opciones;
    borrador.registrar({
      base: () => this.retrato((clave, p) =>
        [...p.quitar.keys()].map((id) => [`${prefijo}:${clave}:${id}`, '1'])),
      actual: () => this.retrato((clave, p) =>
        p.subir.map((n) => [`${prefijo}-nuevo:${clave}:${n.id}`, `${n.archivo.name} · ${n.archivo.size}`])),
      persistir: () => this.persistir(),
      descartar: () => this.vaciar(),
      antesDeGuardar: () => this.avisoDeEliminacion(),
      fase: 1,
    });
  }

  nuevoId(): number {
    return this.siguienteId++;
  }

  porSubir(clave: K): P[] {
    return (this.pendientes().get(clave) ?? SIN_PENDIENTES).subir;
  }

  marcadas(clave: K): ReadonlyMap<number, Archivo> {
    return (this.pendientes().get(clave) ?? SIN_PENDIENTES).quitar;
  }

  agregar(clave: K, nuevos: P[]): void {
    if (nuevos.length) this.cambiar(clave, (p) => ({ ...p, subir: [...p.subir, ...nuevos] }));
  }

  quitarPorSubir(clave: K, id: number): void {
    const nuevo = this.porSubir(clave).find((n) => n.id === id);
    if (nuevo) this.opciones.soltar?.(nuevo);
    this.cambiar(clave, (p) => ({ ...p, subir: p.subir.filter((n) => n.id !== id) }));
  }

  marcar(clave: K, archivo: Archivo): void {
    this.cambiar(clave, (p) => ({ ...p, quitar: new Map(p.quitar).set(archivo.id, archivo) }));
  }

  alternar(clave: K, archivo: Archivo): void {
    if (this.marcadas(clave).has(archivo.id)) this.desmarcar(clave, archivo.id);
    else this.marcar(clave, archivo);
  }

  private desmarcar(clave: K, id: number): void {
    this.cambiar(clave, (p) => {
      const quitar = new Map(p.quitar);
      quitar.delete(id);
      return { ...p, quitar };
    });
  }

  private avisoDeEliminacion(): AvisoAntesDeGuardar | null {
    const nombres = [...this.pendientes()]
      .filter(([clave]) => this.opciones.vigente(clave))
      .flatMap(([, p]) => [...p.quitar.values()].map((a) => `${a.nombre}.${a.extension}`));
    return nombres.length ? this.opciones.aviso(nombres) : null;
  }

  private async persistir(): Promise<void> {
    for (const [clave, pendientes] of this.pendientes()) {
      if (!this.opciones.vigente(clave)) {
        this.olvidar(clave);
        continue;
      }

      for (const archivo of pendientes.quitar.values()) {
        try {
          await this.opciones.eliminar(clave, archivo);
        } catch (error) {
          throw new Error(
            `No se pudo eliminar «${archivo.nombre}.${archivo.extension}»: ${mensajeDeError(error, 'error desconocido')}`,
          );
        }
        this.desmarcar(clave, archivo.id);
      }

      const nuevos = this.opciones.subirAlReves ? [...pendientes.subir].reverse() : pendientes.subir;
      for (const nuevo of nuevos) {
        try {
          await this.opciones.subir(clave, nuevo);
        } catch (error) {
          throw new Error(`No se pudo subir «${nuevo.archivo.name}»: ${mensajeDeError(error, 'error desconocido')}`);
        }
        this.quitarPorSubir(clave, nuevo.id);
      }
    }
  }

  private retrato(campos: (clave: K, p: Pendientes<P>) => [string, string][]): Record<string, string> {
    return Object.fromEntries(
      [...this.pendientes()].filter(([clave]) => this.opciones.vigente(clave)).flatMap(([clave, p]) => campos(clave, p)),
    );
  }

  private cambiar(clave: K, transformar: (p: Pendientes<P>) => Pendientes<P>): void {
    this.pendientes.update((todos) => {
      const nuevo = transformar(todos.get(clave) ?? SIN_PENDIENTES);
      const copia = new Map(todos);
      if (nuevo.subir.length || nuevo.quitar.size) copia.set(clave, nuevo);
      else copia.delete(clave);
      return copia;
    });
  }

  private olvidar(clave: K): void {
    this.porSubir(clave).forEach((n) => this.opciones.soltar?.(n));
    this.pendientes.update((todos) => {
      const copia = new Map(todos);
      copia.delete(clave);
      return copia;
    });
  }

  private vaciar(): void {
    [...this.pendientes().keys()].forEach((clave) => this.olvidar(clave));
  }
}
