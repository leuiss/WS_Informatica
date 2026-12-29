import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Borrador } from './borrador';
import { Contenido, PREFIJO_MEDIO } from './contenido';
import { ListaConImagen, Workshops } from './workshops';
import { API, Sobre, mensajeDeError, pedir } from './api';
import {
  LIMITES_SUBIDA, esTipoAdmitido, excesoDePeso, textoDePeso, textoDeTipos, tipoDeSubida,
} from '../modelos';

export type TipoMedio = 'imagen' | 'video' | 'logo';

export interface Medio {
  tipo: TipoMedio;
  url: string;
  /**
   * Vacío en lo ya guardado: la base de datos solo guarda la ruta, y el
   * servidor renombra cada archivo con un UUID al subirlo.
   */
  nombre: string;
  /** De lo ya guardado, `null` hasta que se lee del archivo (`pedirPeso`). */
  pesoMb: number | null;
}

/**
 * Medios de fábrica: los que trae la plataforma recién instalada.
 *
 * Son **rutas** a `frontend/public/inicio/` y `frontend/public/logos/`, no
 * contenido: viajan en el repositorio y se sirven como archivo estático
 * (nginx.conf los cachea solo una hora). Reemplazarlos exige
 * `pagina-principal.modificar` o `encabezado-pie.modificar`, ambos exclusivos
 * del administrador en la Tabla RBAC v13.
 *
 * El peso es el del archivo en disco y solo se usa para el pie del recuadro;
 * si cambias un archivo, actualiza también su cifra.
 */
const POR_DEFECTO: Record<string, Medio> = {
  'inicio.portada': {
    tipo: 'imagen', url: '/inicio/portada.webp', nombre: 'portada.webp', pesoMb: 0.16,
  },
  'inicio.que-es.video': {
    tipo: 'video', url: '/inicio/que-es.mp4', nombre: 'que-es.mp4', pesoMb: 2.8,
  },
  'inicio.charlas.imagen': {
    tipo: 'imagen', url: '/inicio/charlas.webp', nombre: 'charlas.webp', pesoMb: 0.05,
  },
  'inicio.talleres.imagen': {
    tipo: 'imagen', url: '/inicio/talleres.webp', nombre: 'talleres.webp', pesoMb: 0.07,
  },
  // Las tres razones de «¿Por qué participar?», de izquierda a derecha.
  'inicio.razon.1': {
    tipo: 'imagen', url: '/inicio/conexion.webp', nombre: 'conexion.webp', pesoMb: 0.09,
  },
  'inicio.razon.2': {
    tipo: 'imagen', url: '/inicio/tendencias.webp', nombre: 'tendencias.webp', pesoMb: 0.05,
  },
  'inicio.razon.3': {
    tipo: 'imagen', url: '/inicio/premios.webp', nombre: 'premios.webp', pesoMb: 0.07,
  },
  'marca.izquierda.logo': {
    tipo: 'logo', url: '/logos/uach.webp', nombre: 'uach.webp', pesoMb: 0.04,
  },
  'marca.derecha.logo': {
    tipo: 'logo', url: '/logos/informatica.webp', nombre: 'informatica.webp', pesoMb: 0.02,
  },
};


/**
 * Archivo elegido en pantalla y todavía sin subir. `archivo: null` es «quitar
 * lo subido y volver al de fábrica».
 */
interface Pendiente {
  archivo: File | null;
  /** URL local para enseñarlo sin haberlo subido. */
  url: string;
}

/**
 * Dónde se guarda la referencia de cada recuadro: en una columna de su fila o,
 * lo que no pertenece a nadie en concreto, en `contenidos`.
 */
type Destino =
  | { tipo: 'global' }
  | { tipo: 'fila'; lista: ListaConImagen; id: number; campo: string };

/** `<prefijo>.<id>.<recuadro>` → la columna donde vive esa imagen. */
const COLUMNAS: Record<string, { lista: ListaConImagen; campo: string }> = {
  'workshop.portada': { lista: 'ediciones', campo: 'imagen' },
  'exposicion.foto': { lista: 'exposiciones', campo: 'imgExpositor1' },
  'taller.foto': { lista: 'talleres', campo: 'imgTallerista1' },
  // Si la exposición o el taller lo dan dos personas. Solo visual: el
  // encargado sigue siendo uno.
  'exposicion.foto2': { lista: 'exposiciones', campo: 'imgExpositor2' },
  'taller.foto2': { lista: 'talleres', campo: 'imgTallerista2' },
};

function destinoDe(clave: string): Destino {
  // El recuadro admite dígitos (`foto2`); el id va siempre en medio.
  const partes = /^([a-z]+)\.(-?\d+)\.([a-z0-9]+)$/.exec(clave);
  const columna = partes && COLUMNAS[`${partes[1]}.${partes[3]}`];
  if (!partes || !columna) return { tipo: 'global' };
  return { tipo: 'fila', lista: columna.lista, id: Number(partes[2]), campo: columna.campo };
}

/** La misma clave con otro id: `exposicion.-3.foto` → `exposicion.15.foto`. */
function claveConId(clave: string, id: number): string {
  return clave.replace(/^([a-z]+)\.-?\d+\./, `$1.${id}.`);
}

/**
 * Imágenes y videos de los recuadros de medio.
 *
 * Cada recuadro tiene una clave estable (`inicio.portada`,
 * `workshop.3.portada`, `exposicion.7.foto`) y su referencia —la ruta que
 * devuelve la API al subir— se guarda según a qué pertenece: si es de una
 * edición, una exposición o un taller, en la columna correspondiente de su
 * fila; lo global (inicio, logos), en `contenidos`, con la clave
 * `medio.<clave>`.
 *
 * Elegir un archivo no lo sube: queda pendiente hasta «Guardar cambios».
 * Así, descartar no deja en el servidor archivos que nadie usa. Vale también
 * para la foto de una tarjeta nueva, que aún no existe en el servidor: se
 * guarda después que la tarjeta (fase 1), ya con el id que esta recibió.
 */
@Injectable({ providedIn: 'root' })
export class Medios {
  private readonly http = inject(HttpClient);
  private readonly borrador = inject(Borrador);
  private readonly contenido = inject(Contenido);
  private readonly workshops = inject(Workshops);

  private readonly pendientes = signal<Record<string, Pendiente>>({});

  /**
   * Peso en MB de cada medio guardado, por URL. No está en la base de datos:
   * se lee del propio archivo, una sola vez por sesión.
   */
  private readonly pesosGuardados = signal<Record<string, number>>({});
  private readonly pesosPedidos = new Set<string>();

  constructor() {
    this.borrador.registrar({
      // Lo confirmado ya está en `contenidos` o en su tabla: aquí solo cuentan
      // los pendientes, uno por recuadro, y no los de una tarjeta ya quitada.
      base: () => ({}),
      actual: () =>
        Object.fromEntries(
          Object.entries(this.pendientes())
            .filter(([clave]) => this.vigente(clave))
            .map(([clave, p]) => [
              `medio:${clave}`,
              p.archivo ? `${p.archivo.name} · ${p.archivo.size}` : 'quitado',
            ]),
        ),
      persistir: () => this.persistir(),
      descartar: () => this.vaciarPendientes(),
      // Después de los datos: la foto de una tarjeta nueva necesita la tarjeta.
      fase: 1,
    });

    // Si el guardado se corta después de crear una tarjeta y antes de subir su
    // foto, la foto sigue pendiente y debe verse en la tarjeta, que ya se pinta
    // con su id real.
    effect(() => {
      this.workshops.idsReales();
      untracked(() => this.realojar());
    });
  }

  /** Lo que se muestra en el recuadro: lo pendiente, lo guardado o el de fábrica. */
  obtener(clave: string, tipo: TipoMedio): Medio | null {
    const pendiente = this.pendientes()[clave];
    if (pendiente) {
      return pendiente.archivo
        ? {
            tipo,
            url: pendiente.url,
            nombre: pendiente.archivo.name,
            pesoMb: Number((pendiente.archivo.size / 1024 / 1024).toFixed(2)),
          }
        : (POR_DEFECTO[clave] ?? null);
    }

    const referencia = this.referencia(clave);
    if (referencia) {
      const url = `${API}${referencia}`;
      return { tipo, url, nombre: '', pesoMb: this.pesosGuardados()[url] ?? null };
    }

    return POR_DEFECTO[clave] ?? null;
  }

  /**
   * Lee el peso de un medio guardado para el pie del recuadro. Basta la
   * cabecera (`HEAD`): el tamaño viene en `Content-Length`, que el navegador
   * deja leer aunque la API esté en otro origen. Si no llega, el pie dice solo
   * «Archivo guardado».
   */
  pedirPeso(url: string): void {
    if (this.pesosPedidos.has(url)) return;
    this.pesosPedidos.add(url);
    this.http.head(url, { observe: 'response' }).subscribe({
      next: (respuesta) => {
        const bytes = Number(respuesta.headers.get('Content-Length'));
        if (bytes > 0) {
          this.pesosGuardados.update((pesos) => ({
            ...pesos,
            [url]: Number((bytes / 1024 / 1024).toFixed(2)),
          }));
        }
      },
      error: () => undefined,
    });
  }

  /** ¿Hay un archivo subido (o por subir), o lo que se ve es el de fábrica? */
  esPropio(clave: string): boolean {
    const pendiente = this.pendientes()[clave];
    return pendiente ? pendiente.archivo !== null : this.referencia(clave) !== null;
  }

  /**
   * Las fotos de una tarjeta que se enseñan fuera de edición: las subidas (o
   * por subir) —una, o dos si la dan dos personas— y, sin ninguna, el recuadro
   * vacío de la primera. Lo usan las tarjetas de talleres y de exposiciones.
   */
  fotosVisibles(claves: readonly string[]): string[] {
    const propias = claves.filter((clave) => this.esPropio(clave));
    return propias.length ? propias : claves.slice(0, 1);
  }

  /** ¿Este recuadro tiene medio de fábrica al que volver si se quita el subido? */
  tienePorDefecto(clave: string): boolean {
    return clave in POR_DEFECTO;
  }

  /** Lo que puede pesar lo que se sube a un recuadro de este tipo (`LIMITES_SUBIDA`). */
  limite(tipo: TipoMedio): number {
    return LIMITES_SUBIDA[tipo];
  }

  /** El mismo límite, escrito: «1.6 MB», «500 KB». */
  limiteTexto(tipo: TipoMedio): string {
    return textoDePeso(this.limite(tipo));
  }

  /**
   * Deja un archivo pendiente en el recuadro.
   * Devuelve un mensaje de error, o cadena vacía si todo salió bien.
   */
  async subir(clave: string, tipo: TipoMedio, archivo: File): Promise<string> {
    const esperado = tipo === 'video' ? 'video/' : 'image/';
    if (!archivo.type.startsWith(esperado)) {
      return `Ese archivo no es ${tipo === 'video' ? 'un video' : 'una imagen'}.`;
    }

    // Solo los formatos que el recuadro sabe mostrar (`EXTENSIONES_MEDIO` en la
    // API): un .bmp o un .mov sí son imagen y video, pero la API los rechazaría
    // al guardar, con lo anterior ya guardado.
    const destino = tipo === 'video' ? 'video' : 'imagen';
    if (!esTipoAdmitido(archivo.name, destino)) {
      return `«${archivo.name}» no se admite: solo archivos ${textoDeTipos(destino)}.`;
    }

    // El del recuadro y, si es menor, el de su formato: un SVG pesa como mucho
    // 500 KB también en el recuadro de una foto. La API aplica los mismos.
    const limite = Math.min(this.limite(tipo), LIMITES_SUBIDA[tipoDeSubida(archivo.name)]);
    const exceso = excesoDePeso(archivo.name, archivo.size, limite);
    if (exceso) return `${exceso}.`;

    this.fijarPendiente(clave, { archivo, url: URL.createObjectURL(archivo) });
    return '';
  }

  /**
   * Quita el archivo subido. Si el recuadro tiene medio de fábrica, vuelve a
   * mostrarse ese; si no, queda el marcador.
   */
  quitar(clave: string): void {
    if (this.referencia(clave) !== null) {
      this.fijarPendiente(clave, { archivo: null, url: '' });
    } else {
      // Solo había algo elegido sin subir: basta con olvidarlo.
      this.olvidarPendiente(clave);
    }
  }

  // ─── Guardado ─────────────────────────────────────────────────────────

  private async persistir(): Promise<void> {
    // Las tarjetas nuevas ya se crearon (fase 0): sus fotos pasan a su id real.
    this.realojar();
    const globales: Record<string, string | null> = {};

    try {
      for (const [clave, pendiente] of Object.entries(this.pendientes())) {
        const destino = destinoDe(clave);
        if (!this.vigente(clave)) {
          // La tarjeta se quitó antes de guardar: su foto ya no tiene dónde ir.
          this.olvidarPendiente(clave);
          continue;
        }
        // No debería quedar ninguna: si su tarjeta no se creó, el guardado se
        // detuvo antes de llegar aquí. Por si acaso, sigue pendiente.
        if (destino.tipo === 'fila' && destino.id < 0) continue;

        const ruta = pendiente.archivo ? await this.subirArchivo(pendiente.archivo) : null;

        // Del archivo que se sustituye se encarga el servidor al guardar la
        // nueva ruta: es quien sabe si alguien más lo estaba usando.
        if (destino.tipo === 'global') {
          globales[PREFIJO_MEDIO + clave] = ruta;
        } else {
          await this.workshops.fijarImagen(destino.lista, destino.id, destino.campo, ruta);
          this.olvidarPendiente(clave);
        }
      }

      if (Object.keys(globales).length) {
        await this.contenido.guardarDirecto(globales);
        Object.keys(globales).forEach((c) => this.olvidarPendiente(c.slice(PREFIJO_MEDIO.length)));
      }
    } catch (error) {
      throw new Error(`No se pudieron guardar las imágenes: ${mensajeDeError(error, 'error desconocido')}`);
    }
  }

  private async subirArchivo(archivo: File): Promise<string> {
    const formulario = new FormData();
    formulario.append('archivo', archivo);
    const subido = await pedir(this.http.post<Sobre<{ ruta: string }>>(`${API}/medios`, formulario));
    return subido.ruta;
  }

  // ─── Internos ─────────────────────────────────────────────────────────

  /** ¿Sigue habiendo dónde guardarlo? Lo global siempre; lo de una tarjeta, si sigue en pantalla. */
  private vigente(clave: string): boolean {
    const destino = destinoDe(clave);
    return destino.tipo === 'global' || this.workshops.existeEnPantalla(destino.lista, destino.id);
  }

  /**
   * Pasa al id real lo elegido para una tarjeta nueva en cuanto esta se crea
   * en el servidor: la clave lleva el id (`exposicion.-3.foto`), y la tarjeta
   * guardada ya se pinta con el suyo (`exposicion.15.foto`).
   */
  private realojar(): void {
    const actuales = Object.entries(this.pendientes());
    let movidas = 0;
    const realojados = actuales.map(([clave, pendiente]): [string, Pendiente] => {
      const destino = destinoDe(clave);
      if (destino.tipo === 'global' || destino.id > 0) return [clave, pendiente];
      const real = this.workshops.idReal(destino.lista, destino.id);
      if (real === undefined) return [clave, pendiente];
      movidas++;
      return [claveConId(clave, real), pendiente];
    });
    if (movidas) this.pendientes.set(Object.fromEntries(realojados));
  }

  /** La ruta guardada en el servidor para un recuadro, o `null`. */
  private referencia(clave: string): string | null {
    const destino = destinoDe(clave);
    if (destino.tipo === 'global') return this.contenido.valorServidor(PREFIJO_MEDIO + clave);
    return this.workshops.imagenDe(destino.lista, destino.id, destino.campo);
  }

  private fijarPendiente(clave: string, pendiente: Pendiente): void {
    this.liberarUrl(clave);
    this.pendientes.update((actual) => ({ ...actual, [clave]: pendiente }));
  }

  private olvidarPendiente(clave: string): void {
    this.liberarUrl(clave);
    this.pendientes.update((actual) => {
      const copia = { ...actual };
      delete copia[clave];
      return copia;
    });
  }

  private vaciarPendientes(): void {
    Object.keys(this.pendientes()).forEach((clave) => this.liberarUrl(clave));
    this.pendientes.set({});
  }

  /** Las URL locales retienen el archivo en memoria hasta que se liberan. */
  private liberarUrl(clave: string): void {
    const url = this.pendientes()[clave]?.url;
    if (url) URL.revokeObjectURL(url);
  }
}
