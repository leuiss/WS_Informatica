import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import {
  AUSPICIADORES_DE_FABRICA, AuspiciadorSubido, CLAVE_AUSPICIADORES, FORMATOS_AUSPICIADOR, LIMITES_SUBIDA,
  ListaAuspiciadores, MAXIMO_AUSPICIADORES, excesoDePeso, extensionDe, leerAuspiciadores, nombreDeLogo,
} from '../modelos';
import { API, Sobre, mensajeDeError, pedir } from './api';
import { AvisoAntesDeGuardar, Borrador } from './borrador';
import { Contenido } from './contenido';
import { ANCHOS_MEDIO, urlReducida } from '../utilidades/medio-reducido';

/** Un logo del carrusel, tal como se pinta. */
export interface LogoAuspiciador {
  /** Lo identifica en la lista: su ruta, o `nuevo:<id>` si aún no se ha subido. */
  clave: string;
  url: string;
  nombre: string;
  origen: 'fabrica' | 'subido' | 'nuevo';
  /** Guardado, y marcado con la papelera para quitarlo al guardar. */
  marcado: boolean;
}

/** Un logo elegido en el modo edición y todavía sin subir. */
interface LogoPorSubir {
  id: number;
  archivo: File;
  /** Dirección local (`blob:`) para enseñarlo antes de que exista en el servidor. */
  url: string;
  nombre: string;
}

/** Un logo guardado: de fábrica o subido. */
interface LogoGuardado {
  ruta: string;
  url: string;
  nombre: string;
  origen: 'fabrica' | 'subido';
}

/**
 * Los logos del carrusel «Auspiciadores destacados» del inicio: los de
 * fábrica (`AUSPICIADORES_DE_FABRICA`) menos los quitados, y después los
 * subidos, en el orden en que se subieron.
 *
 * En el modo edición, como las fotos de la galería: «Agregar logo» deja los
 * elegidos pendientes, y la papelera marca para quitar los guardados (o suelta
 * uno por subir). Cada uno suma un cambio a la barra, «Descartar» lo deshace
 * todo y quitar se confirma antes de guardar: un logo subido se borra del
 * servidor, y uno de fábrica solo vuelve cambiando el código.
 *
 * Va en la fase 1, como los medios: primero se suben los nuevos (`POST
 * /medios`), y con sus rutas se guarda la lista en `contenidos`.
 */
@Injectable({ providedIn: 'root' })
export class Auspiciadores {
  private readonly http = inject(HttpClient);
  private readonly borrador = inject(Borrador);
  private readonly contenido = inject(Contenido);

  private readonly porSubir = signal<LogoPorSubir[]>([]);
  /** Rutas de los logos guardados que la papelera marcó. */
  private readonly marcados = signal<ReadonlySet<string>>(new Set());
  /**
   * Los ya subidos de un guardado que se cortó después: al reintentar no se
   * vuelven a subir.
   */
  private readonly rutasSubidas = new Map<number, string>();
  private siguienteId = 1;

  private readonly guardada = computed(() =>
    leerAuspiciadores(this.contenido.valorServidor(CLAVE_AUSPICIADORES)),
  );

  private readonly guardados = computed<LogoGuardado[]>(() => {
    const { quitados, subidos } = this.guardada();
    return [
      ...AUSPICIADORES_DE_FABRICA.filter((ruta) => !quitados.includes(ruta)).map(
        (ruta): LogoGuardado => ({ ruta, url: ruta, nombre: nombreDeLogo(ruta), origen: 'fabrica' }),
      ),
      ...subidos.map(
        // Reducido: en el carrusel mide 80 px de alto.
        (s): LogoGuardado => ({
          ruta: s.ruta, url: urlReducida(`${API}${s.ruta}`, ANCHOS_MEDIO.recuadro), nombre: s.nombre, origen: 'subido',
        }),
      ),
    ];
  });

  /** Todos, en el modo edición: los marcados siguen a la vista, apagados. */
  readonly enEdicion = computed<LogoAuspiciador[]>(() => [
    ...this.guardados().map((logo) => ({
      clave: logo.ruta, url: logo.url, nombre: logo.nombre, origen: logo.origen,
      marcado: this.marcados().has(logo.ruta),
    })),
    ...this.porSubir().map((logo): LogoAuspiciador => ({
      clave: `nuevo:${logo.id}`, url: logo.url, nombre: logo.nombre, origen: 'nuevo', marcado: false,
    })),
  ]);

  /** Los que se ven en el carrusel. Fuera del modo edición no queda nada pendiente: son los guardados. */
  readonly visibles = computed(() => this.enEdicion().filter((logo) => !logo.marcado));

  /** ¿Cabe otro logo? Cuentan todos los que quedarán: de fábrica, subidos y por subir. */
  readonly caben = computed(() => MAXIMO_AUSPICIADORES - this.visibles().length);

  constructor() {
    this.borrador.registrar({
      // Un logo marcado está en el servidor y no en pantalla; uno por subir, al
      // revés. Cada uno cuenta un cambio.
      base: () => Object.fromEntries(this.guardados().map((logo) => [`auspiciador:${logo.ruta}`, '1'])),
      actual: () => Object.fromEntries([
        ...this.guardados()
          .filter((logo) => !this.marcados().has(logo.ruta))
          .map((logo) => [`auspiciador:${logo.ruta}`, '1']),
        ...this.porSubir().map((logo) => [`auspiciador-nuevo:${logo.id}`, `${logo.archivo.name} · ${logo.archivo.size}`]),
      ]),
      persistir: () => this.persistir(),
      descartar: () => this.vaciar(),
      antesDeGuardar: () => this.avisoDeQuitar(),
      porCompletar: () => (this.porSubir().length && this.caben() < 0 ? 1 : 0),
      fase: 1,
    });
  }

  // ─── Cambios en pantalla ──────────────────────────────────────────────

  /**
   * «Agregar logo»: los elegidos quedan pendientes, sin subir. Menos los que
   * la API rechazaría al guardar: los que no son .png, .jpg o .webp, los que
   * pasan de lo que pesa un logo (`LIMITES_SUBIDA.logo`) y los que ya no caben.
   * Devuelve el aviso para quien los eligió, o `null` si entraron todos.
   */
  agregar(archivos: File[]): string | null {
    const avisos: string[] = [];
    let caben = this.caben();
    let sinSitio = false;
    const nuevos: LogoPorSubir[] = [];

    for (const archivo of archivos) {
      const formato = FORMATOS_AUSPICIADOR[extensionDe(archivo.name)];
      const exceso = excesoDePeso(archivo.name, archivo.size, LIMITES_SUBIDA.logo);
      if (!formato || archivo.type !== formato) {
        avisos.push(`«${archivo.name}» no es .png, .jpg ni .webp: no se agregó`);
      } else if (exceso) {
        avisos.push(`${exceso}: no se agregó`);
      } else if (caben <= 0) {
        sinSitio = true;
      } else {
        caben--;
        nuevos.push({
          id: this.siguienteId++, archivo, url: URL.createObjectURL(archivo), nombre: nombreDeLogo(archivo.name),
        });
      }
    }

    if (sinSitio) avisos.push(`El carrusel de auspiciadores admite como máximo ${MAXIMO_AUSPICIADORES} logos`);
    if (nuevos.length) this.porSubir.update((lista) => [...lista, ...nuevos]);
    return avisos.length ? avisos.join(' · ') : null;
  }

  /** La papelera: marca un logo guardado para quitarlo (o lo desmarca), o suelta uno por subir. */
  alternar(logo: LogoAuspiciador): void {
    if (logo.origen === 'nuevo') {
      const id = Number(logo.clave.slice('nuevo:'.length));
      this.porSubir.update((lista) => lista.filter((l) => {
        if (l.id === id) URL.revokeObjectURL(l.url);
        return l.id !== id;
      }));
      this.rutasSubidas.delete(id);
      return;
    }
    this.marcados.update((marcados) => {
      const copia = new Set(marcados);
      if (!copia.delete(logo.clave)) copia.add(logo.clave);
      return copia;
    });
  }

  // ─── Guardado ─────────────────────────────────────────────────────────

  private avisoDeQuitar(): AvisoAntesDeGuardar | null {
    const quitados = this.guardados().filter((logo) => this.marcados().has(logo.ruta));
    if (!quitados.length) return null;
    return {
      titulo: quitados.length === 1
        ? '¿Quitar un logo de auspiciadores?'
        : `¿Quitar ${quitados.length} logos de auspiciadores?`,
      mensaje: 'Dejarán de verse en el inicio. Los subidos se borrarán del servidor, y los de fábrica ' +
        'solo vuelven cambiando el código. No se puede deshacer.',
      elementos: quitados.map((logo) => logo.nombre),
      confirmar: 'Quitar',
    };
  }

  private async persistir(): Promise<void> {
    if (!this.porSubir().length && !this.marcados().size) return;

    try {
      const nuevos: AuspiciadorSubido[] = [];
      for (const logo of this.porSubir()) {
        let ruta = this.rutasSubidas.get(logo.id);
        if (!ruta) {
          ruta = await this.subir(logo.archivo);
          this.rutasSubidas.set(logo.id, ruta);
        }
        nuevos.push({ ruta, nombre: logo.nombre });
      }

      const { quitados, subidos } = this.guardada();
      const marcados = this.marcados();
      const lista: ListaAuspiciadores = {
        // Solo los que siguen en el código: los demás ya no hace falta recordarlos.
        quitados: AUSPICIADORES_DE_FABRICA.filter((ruta) => quitados.includes(ruta) || marcados.has(ruta)),
        subidos: [...subidos.filter((s) => !marcados.has(s.ruta)), ...nuevos],
      };
      // Sin nada quitado ni subido, la fila vuelve a «de fábrica».
      const valor = lista.quitados.length || lista.subidos.length ? JSON.stringify(lista) : null;
      await this.contenido.guardarDirecto({ [CLAVE_AUSPICIADORES]: valor });
    } catch (error) {
      throw new Error(`No se pudieron guardar los auspiciadores: ${mensajeDeError(error, 'error desconocido')}`);
    }
    this.vaciar();
  }

  private async subir(archivo: File): Promise<string> {
    const formulario = new FormData();
    formulario.append('archivo', archivo);
    return (await pedir(this.http.post<Sobre<{ ruta: string }>>(`${API}/medios`, formulario))).ruta;
  }

  /** Suelta lo pendiente, y las vistas previas que ocupaban memoria. */
  private vaciar(): void {
    this.porSubir().forEach((logo) => URL.revokeObjectURL(logo.url));
    this.porSubir.set([]);
    this.marcados.set(new Set());
    this.rutasSubidas.clear();
  }
}
