import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { DatoUsuario, Rol, Usuario, errorDatoUsuario, errorEdicionUsuario } from '../modelos';
import { Sobre, mensajeDeError, pedir } from './api';
import { Borrador, camposDeLista } from './borrador';
import { descargarCsv } from '../utilidades/csv';

interface PaginaUsuarios {
  elementos: Usuario[];
  total: number;
  totalPaginas: number;
}

/** El máximo que sirve la API por petición (`limite` de `PaginacionDto`). */
const POR_PETICION = 100;

/** El alta devuelve además el enlace para establecer la contraseña. */
export interface UsuarioCreado extends Usuario {
  enlaceContrasena?: string;
}

/**
 * Datos del alta. El teléfono es opcional, pero si viaja vacío el backend lo
 * rechaza por longitud mínima: en ese caso hay que omitirlo, no mandar «».
 */
export interface NuevoUsuario {
  nombreApellido: string;
  correo: string;
  rol: Rol;
  fono?: string;
  /** Edición vinculada; solo tiene sentido para un organizador. */
  fkWorkshop?: number | null;
}

/**
 * Lo que se edita de una cuenta en `/admin/usuarios`, con el modo edición. El
 * correo no: es con el que la persona entra en Auth0. Lo que falte aquí
 * cambiaría en pantalla, pero ni sumaría al contador ni viajaría al guardar.
 */
const EDITABLES_USUARIO = ['nombreApellido', 'rol', 'fkWorkshop', 'fono', 'estado'] as const;
export type CampoUsuario = (typeof EDITABLES_USUARIO)[number];

const DATOS_DE_TEXTO: readonly DatoUsuario[] = ['nombreApellido', 'fono'];

/**
 * Lo que se guardaría de cada campo: sin espacios en los extremos y con el
 * teléfono vacío como `null`. Así escribir «Ana » donde decía «Ana» no cuenta
 * como cambio, y lo que se envía es lo mismo que se comparó.
 */
function normalizado(usuario: Usuario): Pick<Usuario, CampoUsuario> {
  return {
    nombreApellido: usuario.nombreApellido.trim(),
    rol: usuario.rol,
    fkWorkshop: usuario.fkWorkshop,
    fono: usuario.fono?.trim() || null,
    estado: usuario.estado,
  };
}

/** Los campos que cambiaron, ya normalizados: lo que viaja al guardar. */
function diferencias(antes: Usuario, ahora: Usuario): Partial<Pick<Usuario, CampoUsuario>> {
  const a = normalizado(antes);
  const b = normalizado(ahora);
  return Object.fromEntries(
    EDITABLES_USUARIO.filter((c) => a[c] !== b[c]).map((c) => [c, b[c]]),
  ) as Partial<Pick<Usuario, CampoUsuario>>;
}

/** Retrato para el borrador: los campos editables de cada cuenta. */
function retrato(lista: Usuario[]): Record<string, string> {
  return camposDeLista('usuarios', lista.map((u) => ({ id: u.id, ...normalizado(u) })));
}

/**
 * Usuarios de la plataforma, contra la API real.
 *
 * El alta crea también la cuenta en Auth0: es el único camino de entrada,
 * porque la plataforma no permite registro público. Lo que se cambia de las
 * cuentas pasa por el guardado centralizado, como el resto del modo edición:
 * hay dos copias —lo confirmado por el servidor y lo que hay en pantalla—, y
 * nada viaja hasta «Guardar cambios».
 */
@Injectable({ providedIn: 'root' })
export class Usuarios {
  private readonly http = inject(HttpClient);
  private readonly borrador = inject(Borrador);

  private readonly servidor = signal<Usuario[]>([]);
  private readonly local = signal<Usuario[]>([]);
  private readonly _cargando = signal(false);
  private readonly _errorDeCarga = signal<string | null>(null);

  /** Lo que hay en pantalla, con los cambios aún sin guardar. */
  readonly lista = this.local.asReadonly();
  readonly cargando = this._cargando.asReadonly();
  /** Por qué falló la última carga del listado, o `null` si llegó bien. */
  readonly errorDeCarga = this._errorDeCarga.asReadonly();

  constructor() {
    this.borrador.registrar({
      base: () => retrato(this.servidor()),
      actual: () => retrato(this.local()),
      persistir: () => this.persistir(),
      descartar: () => this.local.set(structuredClone(this.servidor())),
      porCompletar: () => this.porCompletar(),
    });
  }

  /**
   * Trae el listado completo. La búsqueda y la paginación de la tabla son del
   * navegador, así que aquí se piden todas las páginas de la API.
   */
  cargar(): void {
    this._cargando.set(true);
    this._errorDeCarga.set(null);
    this.traerTodas()
      .then((lista) => this.incorporar(lista))
      .catch((error) => {
        console.error('[Usuarios] No se pudo cargar el listado:', error);
        this._errorDeCarga.set(mensajeDeError(error, 'No se pudo cargar la lista de usuarios'));
      })
      .finally(() => this._cargando.set(false));
  }

  /**
   * Página a página: la API sirve como mucho `POR_PETICION` cuentas en cada
   * una, y con una sola petición las que pasaran de ahí no se verían en la
   * tabla ni en los selectores de asignación.
   */
  private async traerTodas(): Promise<Usuario[]> {
    const todas: Usuario[] = [];
    for (let pagina = 1; ; pagina++) {
      const { elementos, totalPaginas } = await pedir(
        this.http.get<Sobre<PaginaUsuarios>>(`${environment.apiUrl}/usuarios`, {
          params: { limite: POR_PETICION, pagina },
        }),
      );
      todas.push(...elementos);
      if (pagina >= totalPaginas) return todas;
    }
  }

  crear(datos: NuevoUsuario): Observable<UsuarioCreado> {
    return this.http
      .post<Sobre<UsuarioCreado>>(`${environment.apiUrl}/usuarios`, datos)
      .pipe(
        map((respuesta) => respuesta.datos),
        tap(() => this.cargar()),
      );
  }

  /** Un cambio en pantalla: queda pendiente hasta «Guardar cambios». */
  editar(id: number, cambios: Partial<Pick<Usuario, CampoUsuario>>): void {
    this.local.update((lista) => lista.map((u) => (u.id === id ? { ...u, ...cambios } : u)));
  }

  eliminar(ids: number[]): Observable<{ eliminados: number }> {
    return this.http
      .delete<Sobre<{ eliminados: number }>>(`${environment.apiUrl}/usuarios`, { body: { ids } })
      .pipe(
        map((respuesta) => respuesta.datos),
        tap(() => this.cargar()),
      );
  }

  /**
   * Exporta lo que hay en pantalla, sin volver a pedirlo a la API.
   *
   * `edicionDe` dice qué poner en «Edición vinculada»: el listado solo trae el
   * identificador, los nombres los tiene el servicio de workshops, y la tabla
   * escribe «No aplica» en quien no es organizador.
   */
  exportarCsv(usuarios: Usuario[], edicionDe: (usuario: Usuario) => string = () => ''): void {
    descargarCsv(
      'usuarios-workshop.csv',
      ['Nombres y Apellidos', 'Rol', 'Teléfono', 'Correo', 'Estado', 'Edición vinculada', 'Equipo'],
      usuarios.map((u) => [
        u.nombreApellido, u.rol, u.fono, u.correo,
        u.estado ? 'Activa' : 'Desactivada',
        edicionDe(u),
        u.rol === 'colaborador' ? (u.equipo?.nombre ?? 'Sin equipo') : 'No aplica',
      ]),
    );
  }

  // ─── Guardado centralizado ────────────────────────────────────────────

  /**
   * Datos de texto que la API rechazaría, entre los que cambiaron: mientras
   * quede alguno, «Guardar cambios» no envía nada.
   */
  private readonly porCompletar = computed(() => {
    let faltan = 0;
    for (const usuario of this.local()) {
      const antes = this.servidor().find((s) => s.id === usuario.id);
      if (!antes) continue;
      for (const dato of DATOS_DE_TEXTO) {
        if (usuario[dato] !== antes[dato] && errorDatoUsuario(dato, usuario[dato])) faltan++;
      }
      // Un colaborador sin edición: al pasar a colaborador, o al quitársela.
      const cambiaVinculo = usuario.rol !== antes.rol || usuario.fkWorkshop !== antes.fkWorkshop;
      if (cambiaVinculo && errorEdicionUsuario(usuario)) faltan++;
    }
    return faltan;
  });

  /** Una petición por cuenta con todo lo que cambió en ella. */
  private async persistir(): Promise<void> {
    for (const usuario of this.local()) {
      const antes = this.servidor().find((s) => s.id === usuario.id);
      if (!antes) continue;
      const cambios = diferencias(antes, usuario);
      if (!Object.keys(cambios).length) continue;

      try {
        const guardado = await pedir(
          this.http.patch<Sobre<Usuario>>(`${environment.apiUrl}/usuarios/${usuario.id}`, cambios),
        );
        // Lo que devolvió el servidor pasa a ser lo confirmado y lo que se ve.
        this.servidor.update((lista) => lista.map((u) => (u.id === guardado.id ? guardado : u)));
        this.local.update((lista) => lista.map((u) => (u.id === guardado.id ? guardado : u)));
      } catch (error) {
        throw new Error(
          `No se pudo guardar la cuenta de ${antes.nombreApellido}: ` +
            mensajeDeError(error, 'error desconocido'),
        );
      }
    }
  }

  /**
   * Lo que llega del servidor pasa a ser lo confirmado. En pantalla se
   * conservan los cambios aún sin guardar: un alta o un borrado recargan la
   * lista, y no deben llevarse por delante lo que se estaba editando.
   */
  private incorporar(lista: Usuario[]): void {
    const confirmadosAntes = this.servidor();
    const enPantallaAntes = this.local();
    this.servidor.set(lista);
    this.local.set(
      lista.map((usuario) => {
        const antes = confirmadosAntes.find((u) => u.id === usuario.id);
        const enPantalla = enPantallaAntes.find((u) => u.id === usuario.id);
        return antes && enPantalla ? { ...usuario, ...diferencias(antes, enPantalla) } : usuario;
      }),
    );
  }
}
