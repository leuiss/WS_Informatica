import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { HttpClient, HttpContext, HttpContextToken, HttpErrorResponse } from '@angular/common/http';
import { NavigationEnd, Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { AuthenticationError, AuthService as Auth0 } from '@auth0/auth0-angular';
import { combineLatest, filter, firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Accion, alcanceDe, Rol, Usuario } from '../modelos';

const CLAVE_EDICION = 'workshop.modo-edicion';
/** Sobrevive a la recarga que provoca cerrar sesión en Auth0. */
const CLAVE_AVISO = 'workshop.aviso-sesion';

export const MENSAJE_SESION_CADUCADA =
  'Tu sesión caducó. Vuelve a iniciar sesión y repite lo que estabas haciendo: lo que no guardaste sigue en pantalla.';

const MENSAJE_SIN_ALTA = 'Tu cuenta no está dada de alta en la plataforma. Solicítalo al administrador.';

/**
 * Marca una petición que la persona no pidió (la relectura del perfil al
 * navegar): si responde 401, `sesionCaducadaInterceptor` no avisa de que la
 * sesión caducó. El aviso queda para cuando haga algo que la necesite; si no,
 * saldría al pasar por cualquier página, también por las públicas.
 */
export const SIN_AVISO_DE_SESION = new HttpContextToken<boolean>(() => false);

/**
 * Lo que se espera, tras leer el perfil, antes de volver a pedirlo al cambiar
 * de página o al volver a la pestaña: al entrar, la primera navegación llega
 * justo después de la primera lectura y la repetiría.
 */
const PAUSA_ENTRE_PERFILES = 5_000;

const ACCIONES_DE_EDICION: Accion[] = [
  'pagina-principal.modificar',
  'instancia.modificar',
  'instancia.publicar',
  'instancia.eliminar',
  'instancia.inscripciones',
  'instancia.postulaciones',
  'tallerista.modificar',
  'expositor.modificar',
  'repositorio.modificar',
  'encabezado-pie.modificar',
  'galeria.modificar',
  'usuarios.modificar',
  'usuarios.activar',
  'postulaciones.eliminar',
  'inscripciones.eliminar',
  'tallerista.inscripciones-eliminar',
  'organizacion.equipos',
  'organizacion.tareas-definir',
  'organizacion.hitos',
];

/** Respuesta de `GET /api/auth/perfil`, envuelta por el interceptor del backend. */
interface RespuestaPerfil {
  datos: {
    id: number;
    correo: string;
    nombreApellido: string;
    rol: Rol;
    fkWorkshop: number | null;
    fkEquipo: number | null;
  };
}

/**
 * Sesión y control de acceso basado en roles.
 *
 * Auth0 dice *quién eres*; el rol lo trae el backend desde `usuarios.rol`.
 * La interfaz de este servicio no cambió al conectar Auth0: `puede()`,
 * `puedeSobrePropio()` y el modo edición siguen funcionando igual.
 *
 * Quien no inicia sesión navega como visitante, y eso **no es un rol**: es la
 * ausencia de sesión, representada aquí con `rol() === null`. Lo público no
 * depende de la matriz, sino de que esas pantallas no comprueban permisos.
 */
@Injectable({ providedIn: 'root' })
export class Autenticacion {
  private readonly auth0 = inject(Auth0);
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly avisos = inject(MatSnackBar);

  private readonly _usuario = signal<Usuario | null>(null);
  readonly usuario = this._usuario.asReadonly();

  readonly sesionCaducada = signal(false);

  /** Explica por qué Auth0 aceptó a la persona pero la plataforma no. */
  readonly aviso = signal(this.recuperarAvisoPendiente());

  /** La lectura del perfil en curso a mitad de sesión: dos que se cruzan comparten la misma. */
  private perfilPedido: Promise<void> | null = null;
  /** Cuándo llegó el perfil por última vez (`Date.now()`). */
  private perfilLeidoEn = 0;
  /**
   * La API respondió 401 a la última lectura: la sesión caducó. Hasta que
   * vuelva a llegar el perfil (al renovarla), no se relee al navegar.
   */
  private sinSesionEnApi = false;

  private anunciarResolucion!: () => void;
  /**
   * Se cumple cuando ya se sabe si hay sesión y, de haberla, llegó el perfil.
   * Los guards lo esperan para no rebotar a `/login` durante el arranque.
   */
  readonly sesionResuelta = new Promise<void>((r) => (this.anunciarResolucion = r));

  readonly autenticado = computed(() => this._usuario() !== null);
  readonly rol = computed<Rol | null>(() => this._usuario()?.rol ?? null);

  /**
   * Edición a la que está vinculada la persona, o `null`.
   *
   * Nota 1) de la Tabla RBAC v13: un organizador pertenece a una única edición
   * y por eso no puede modificar las anteriores.
   */
  readonly edicionVinculada = computed(() => this._usuario()?.fkWorkshop ?? null);

  /** Equipo de la organización previa al que pertenece (solo un colaborador), o `null`. */
  readonly equipoPropio = computed(() => this._usuario()?.fkEquipo ?? null);

  /**
   * ¿Tiene una organización previa que ver? El administrador, la de cualquier
   * edición; el organizador y el colaborador, la de la suya, si la tienen.
   */
  readonly veOrganizacion = computed(() => {
    const rol = this.rol();
    if (rol === null) return false;
    const alcance = alcanceDe(rol, 'organizacion.ver');
    return alcance === 'todo' || (alcance === 'edicion-vinculada' && this.edicionVinculada() !== null);
  });
  readonly nombreCompleto = computed(() => {
    const u = this._usuario();
    return u ? u.nombreApellido : 'Visitante';
  });

  /**
   * Modo edición: se recuerda entre recargas. Con él activo, recargar está
   * bloqueado (`BloqueoEdicion`), pero si la persona insiste desde el aviso
   * del navegador vuelve en modo edición, aunque lo no guardado se pierda.
   * `editando()` comprueba además el permiso, así que restaurarlo nunca deja
   * controles a la vista de quien no puede usarlos.
   *
   * Para desactivarlo, `BloqueoEdicion.salirDelModoEdicion()`: comprueba que
   * no quede nada pendiente. Escribir aquí `false` directamente se lo salta.
   */
  readonly modoEdicion = signal(this.recuperarModoEdicion());

  /** ¿El rol actual puede modificar algo en la plataforma? */
  readonly puedeEditarAlgo = computed(() =>
    ACCIONES_DE_EDICION.some((accion) => this.puede(accion)),
  );

  /** Puerta única del modo edición: interruptor activo **y** con permiso. */
  readonly editando = computed(() => this.modoEdicion() && this.puedeEditarAlgo());

  constructor() {
    effect(() => {
      const activo = this.modoEdicion();
      try {
        localStorage.setItem(CLAVE_EDICION, String(activo));
      } catch {
        /* almacenamiento no disponible */
      }
    });

    // `isLoading$` evita actuar mientras el SDK procesa la vuelta de Auth0:
    // sin ese filtro, el primer `false` de `isAuthenticated$` haría creer que
    // no hay sesión y los guards rebotarían a `/login` al recargar.
    combineLatest([this.auth0.isLoading$, this.auth0.isAuthenticated$])
      .pipe(filter(([cargando]) => !cargando))
      .subscribe(([, haySesion]) => {
        if (!haySesion) {
          this._usuario.set(null);
          this.modoEdicion.set(false);
          this.anunciarResolucion();
          // Venimos de un rechazo: hay que enseñar el motivo, porque la vuelta
          // de Auth0 deja al navegador en la portada, donde no se ve.
          if (this.aviso()) void this.router.navigate(['/login']);
          return;
        }
        this.cargarPerfil();
      });

    // Cuando Auth0 rechaza el acceso vuelve con `?error=…` en la dirección, y
    // el SDK la limpia enseguida. Sin esto, el motivo se perdería de vista.
    this.auth0.error$.subscribe((error) => {
      if (!(error instanceof AuthenticationError)) {
        console.warn('[Auth0] No se pudo comprobar la sesión:', error);
        return;
      }
      console.error('[Auth0] Error de inicio de sesión:', error);
      this.aviso.set(`Auth0 rechazó el inicio de sesión: ${error.message}`);
      this.anunciarResolucion();
      void this.router.navigate(['/login']);
    });

    // El rol, la edición vinculada y el equipo los cambian otros mientras esta
    // persona navega: se vuelven a leer al cambiar de página y al volver a la
    // pestaña, para que la pantalla diga lo mismo que ya aplica la API.
    this.router.events
      .pipe(filter((evento) => evento instanceof NavigationEnd))
      .subscribe(() => this.actualizarPerfilSiToca());
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) this.actualizarPerfilSiToca();
    });
  }

  /** Lleva a la pantalla de Auth0. Nunca ofrece registro: no existe. */
  iniciarSesion(): void {
    this.aviso.set('');
    this.auth0.loginWithRedirect().subscribe();
  }

  /**
   * Como `iniciarSesion`, pero obliga a Auth0 a pedir las credenciales.
   *
   * Auth0 guarda su propia sesión, aparte de la de la plataforma: sin
   * `prompt: 'login'` la reutilizaría y devolvería a la misma persona sin
   * preguntar, así que «cambiar de cuenta» no cambiaría nada.
   */
  cambiarDeCuenta(): void {
    this.aviso.set('');
    this.auth0.loginWithRedirect({ authorizationParams: { prompt: 'login' } }).subscribe();
  }

  cerrarSesion(): void {
    this.modoEdicion.set(false);
    this._usuario.set(null);
    this.auth0.logout({ logoutParams: { returnTo: window.location.origin } }).subscribe();
  }

  alternarModoEdicion(): void {
    if (!this.puedeEditarAlgo()) return;
    this.modoEdicion.update((v) => !v);
  }

  marcarSesionCaducada(): void {
    if (this.sesionCaducada()) return;
    this.sesionCaducada.set(true);
    const aviso = this.avisos.open(MENSAJE_SESION_CADUCADA, 'Iniciar sesión');
    aviso.onAction().subscribe(() => void this.renovarSesion());
    aviso.afterDismissed().subscribe(({ dismissedByAction }) => {
      if (!dismissedByAction) this.sesionCaducada.set(false);
    });
  }

  private async renovarSesion(): Promise<void> {
    try {
      await firstValueFrom(this.auth0.loginWithPopup());
      this.cargarPerfil();
    } catch {
      this.avisos.open(
        'No se pudo abrir la ventana para iniciar sesión. Permite las ventanas emergentes de este sitio y vuelve a intentarlo.',
        'Cerrar',
        { duration: 8000 },
      );
    } finally {
      this.sesionCaducada.set(false);
    }
  }

  /**
   * ¿Tiene esta acción, con el alcance que sea?
   *
   * Consulta la matriz RBAC (documentacion/RBAC_v13.xlsx). Sin sesión no
   * hay rol, y por tanto ningún permiso: las pantallas públicas no pasan por
   * aquí. Sirve para lo que no depende de un registro —enseñar una entrada del
   * menú, entrar en una pantalla—; cuando hay una edición o una actividad de
   * por medio, la pregunta correcta es `puedeEn()` o `puedeEditarActividad()`.
   */
  puede(accion: Accion): boolean {
    const rol = this.rol();
    return rol !== null && alcanceDe(rol, accion) !== null;
  }

  /**
   * ¿Puede esta acción **sobre esta edición**?
   *
   * Aquí es donde se aplica «Sólo de su workshop vinculado»: el organizador
   * solo alcanza a la edición que tiene asignada, y sin ninguna no alcanza a
   * nada. El mismo criterio que `puedeEnEdicion()` en el backend, que es quien
   * manda; esto solo evita enseñar botones que la API va a rechazar.
   */
  puedeEn(accion: Accion, workshopId: number | null | undefined): boolean {
    const rol = this.rol();
    if (rol === null) return false;

    switch (alcanceDe(rol, accion)) {
      case 'todo':
        return true;
      case 'edicion-vinculada':
        return this.edicionVinculada() !== null && this.edicionVinculada() === workshopId;
      default:
        return false;
    }
  }

  /**
   * Restricción «sólo de su taller / su exposición» de la Tabla RBAC v13.
   *
   * `puede()` responde si el rol tiene la acción; esto añade sobre qué
   * registro. Solo decide para quien tiene alcance `actividad-propia`: el
   * organizador y el administrador pasan por `puedeEn()`.
   */
  puedeSobrePropio(accion: Accion, duenoId: number | null | undefined): boolean {
    const rol = this.rol();
    if (rol === null) return false;
    if (alcanceDe(rol, accion) !== 'actividad-propia') return false;
    return duenoId != null && this.usuario()?.id === duenoId;
  }

  /**
   * ¿Puede editar esta exposición o taller y gestionar sus archivos?
   *
   * Reúne las tres columnas de la fila: la persona asignada sobre la suya, el
   * organizador sobre las de su edición vinculada y el administrador sobre
   * todas.
   */
  puedeEditarActividad(
    accion: Accion,
    workshopId: number | null | undefined,
    asignadoId: number | null,
  ): boolean {
    return this.puedeEn(accion, workshopId) || this.puedeSobrePropio(accion, asignadoId);
  }

  /**
   * ¿Puede esta acción sobre este equipo de la organización previa? El
   * colaborador, sobre el suyo («sólo de su equipo»); el organizador, sobre los
   * de su edición; el administrador, sobre todos. El mismo criterio que
   * `puedeEnEquipo()` en el backend, que es quien manda.
   */
  puedeEnEquipo(accion: Accion, equipo: { id: number; fkWorkshop: number }): boolean {
    const rol = this.rol();
    if (rol === null) return false;
    if (alcanceDe(rol, accion) === 'equipo-propio') {
      return this.equipoPropio() !== null && this.equipoPropio() === equipo.id &&
        this.edicionVinculada() === equipo.fkWorkshop;
    }
    return this.puedeEn(accion, equipo.fkWorkshop);
  }

  tieneRol(...roles: Rol[]): boolean {
    const rol = this.rol();
    return rol !== null && roles.includes(rol);
  }

  /**
   * Vuelve a leer el perfil a mitad de sesión. El administrador cambia el rol
   * o la edición vinculada, y un organizador pone o saca a un colaborador de
   * su equipo, mientras esa persona navega: la API ya decide con lo de la base
   * de datos, pero la pantalla seguía con lo del inicio de sesión hasta
   * recargarla (un colaborador recién asignado no veía su equipo). Lo piden
   * también las páginas que dependen del equipo o de la edición al cargarse.
   *
   * Nunca falla: sin conexión, o con la sesión caducada, se queda lo que
   * había. Esta lectura no avisa de que la sesión caducó: lo hace la siguiente
   * petición que la persona haga y que la necesite.
   */
  actualizarPerfil(): Promise<void> {
    if (!this.autenticado()) return Promise.resolve();
    this.perfilPedido ??= firstValueFrom(this.http.get<RespuestaPerfil>(`${environment.apiUrl}/auth/perfil`, {
      context: new HttpContext().set(SIN_AVISO_DE_SESION, true),
    }))
      .then(({ datos }) => this.fijarPerfil(datos))
      .catch((error: unknown) => {
        if (!(error instanceof HttpErrorResponse)) return;
        if (error.status === 401) this.sinSesionEnApi = true;
        // Sin alta o desactivada desde que entró: como al iniciar sesión.
        if (error.status === 403) this.rechazar(error.error?.error?.mensaje ?? MENSAJE_SIN_ALTA);
      })
      .finally(() => (this.perfilPedido = null));
    return this.perfilPedido;
  }

  /**
   * Al cambiar de página o volver a la pestaña, si hace un rato que no se lee
   * y la sesión no caducó: con ella caducada, cada intento sería otro 401.
   */
  private actualizarPerfilSiToca(): void {
    if (this.sinSesionEnApi) return;
    if (Date.now() - this.perfilLeidoEn >= PAUSA_ENTRE_PERFILES) void this.actualizarPerfil();
  }

  /**
   * La sesión con lo que dice el perfil. Si no cambió nada, no se toca: así
   * las pantallas que siguen a la persona (la sala en vivo) no vuelven a
   * empezar por una lectura que dice lo mismo.
   */
  private fijarPerfil(datos: RespuestaPerfil['datos']): void {
    this.perfilLeidoEn = Date.now();
    this.sinSesionEnApi = false;
    const actual = this._usuario();
    const igual = !!actual && actual.id === datos.id && actual.rol === datos.rol &&
      actual.fkWorkshop === datos.fkWorkshop && actual.fkEquipo === datos.fkEquipo &&
      actual.nombreApellido === datos.nombreApellido && actual.correo === datos.correo;
    if (igual) return;
    this._usuario.set({
      id: datos.id,
      nombreApellido: datos.nombreApellido,
      correo: datos.correo,
      rol: datos.rol,
      fkWorkshop: datos.fkWorkshop,
      fkEquipo: datos.fkEquipo,
      // El perfil no trae el teléfono; y si llegó, la cuenta está activa.
      fono: null,
      estado: true,
    });
  }

  /**
   * Pide al backend quién es la persona y con qué rol.
   *
   * Un 403 significa que Auth0 la autenticó pero la plataforma no la admite:
   * sin alta previa o con la cuenta desactivada. Es la regla que impide el
   * autorregistro, y quien decide es el backend.
   */
  private cargarPerfil(): void {
    this.http.get<RespuestaPerfil>(`${environment.apiUrl}/auth/perfil`).subscribe({
      next: ({ datos }) => {
        this.fijarPerfil(datos);
        this.aviso.set('');
        this.anunciarResolucion();
      },
      error: (error: HttpErrorResponse) => {
        this._usuario.set(null);
        this.anunciarResolucion();

        if (error.status === 403) {
          // El backend envuelve sus errores: `{ exito, codigo, error: { mensaje } }`.
          // Usar su texto distingue «sin alta» de «cuenta desactivada».
          this.rechazar(error.error?.error?.mensaje ?? MENSAJE_SIN_ALTA);
          return;
        }

        this.aviso.set('No pudimos verificar tu sesión. Vuelve a intentarlo.');
      },
    });
  }

  /**
   * La plataforma no admite a esta persona, pero Auth0 sí la reconoce y
   * mantiene su propia sesión. Si no la cerramos, cada intento de entrar
   * repetiría el mismo rechazo sin pedir credenciales y quedaría atrapada
   * en un bucle. El motivo viaja por `sessionStorage` porque cerrar sesión
   * recarga la página entera y se perdería.
   */
  private rechazar(motivo: string): void {
    this.aviso.set(motivo);
    try {
      sessionStorage.setItem(CLAVE_AVISO, motivo);
    } catch {
      /* almacenamiento no disponible */
    }
    this.auth0.logout({ logoutParams: { returnTo: window.location.origin } }).subscribe();
  }

  /** Lee el motivo guardado antes de cerrar sesión y lo consume. */
  private recuperarAvisoPendiente(): string {
    try {
      const motivo = sessionStorage.getItem(CLAVE_AVISO) ?? '';
      if (motivo) sessionStorage.removeItem(CLAVE_AVISO);
      return motivo;
    } catch {
      return '';
    }
  }

  private recuperarModoEdicion(): boolean {
    try {
      return localStorage.getItem(CLAVE_EDICION) === 'true';
    } catch {
      return false;
    }
  }
}
