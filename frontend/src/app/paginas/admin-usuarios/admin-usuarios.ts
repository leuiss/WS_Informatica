import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { HttpErrorResponse } from '@angular/common/http';
import { finalize } from 'rxjs';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Autenticacion } from '../../core/servicios/autenticacion';
import { Usuarios } from '../../core/servicios/usuarios';
import { Workshops } from '../../core/servicios/workshops';
import {
  DatoUsuario, MAXIMOS_USUARIO, MINIMOS_USUARIO, ROLES, Rol, Usuario, errorDatoUsuario, errorEdicionUsuario,
} from '../../core/modelos';
import { PATRON_CORREO, minimoRecortado } from '../../core/utilidades/contacto';
import { normalizar } from '../../core/utilidades/texto';
import {
  DatosConfirmacion, DialogoConfirmacion,
} from '../../compartido/dialogo-confirmacion/dialogo-confirmacion';

const POR_PAGINA = 10;

@Component({
  selector: 'app-admin-usuarios',
  imports: [
    ReactiveFormsModule, MatButtonModule, MatIconModule, MatSelectModule, MatCheckboxModule,
    MatTooltipModule,
  ],
  templateUrl: './admin-usuarios.html',
  styleUrl: './admin-usuarios.scss',
})
export class AdminUsuarios {
  protected readonly auth = inject(Autenticacion);
  protected readonly usuarios = inject(Usuarios);
  protected readonly workshops = inject(Workshops);
  private readonly fb = inject(FormBuilder);
  private readonly aviso = inject(MatSnackBar);
  private readonly ventanas = inject(MatDialog);

  protected readonly roles = ROLES;
  protected readonly maximos = MAXIMOS_USUARIO;
  protected readonly busqueda = signal('');
  /** La página que se pidió con las flechas; la que se ve es `pagina`. */
  private readonly paginaElegida = signal(1);
  protected readonly seleccionados = signal<Set<number>>(new Set());
  protected readonly mostrarFormulario = signal(false);

  /** Enlace de un solo uso que devuelve el alta, para entregárselo a la persona. */
  protected readonly enlaceContrasena = signal('');

  /**
   * Un alta en curso: Auth0 puede tardar en crear la cuenta y el enlace, y
   * mientras tanto «Nuevo Usuario» y «Agregar» no se pueden pulsar. Sin esto,
   * cada clic de más enviaba otra alta a la API.
   */
  protected readonly creando = signal(false);

  // Los mismos límites que la API (`MINIMOS_USUARIO` / `MAXIMOS_USUARIO`): sin
  // ellos, el alta salía y volvía rechazada con el mensaje en inglés.
  protected readonly formulario = this.fb.nonNullable.group({
    // Los mínimos, sin los espacios de los extremos: es como mide la API.
    nombreApellido: ['', [
      Validators.required, minimoRecortado(MINIMOS_USUARIO.nombreApellido),
      Validators.maxLength(MAXIMOS_USUARIO.nombreApellido),
    ]],
    // Sin rol de partida: con uno elegido de antemano, era fácil dar de alta a
    // alguien con un rol que nadie escogió.
    rol: [null as Rol | null, Validators.required],
    fono: ['', [minimoRecortado(MINIMOS_USUARIO.fono), Validators.maxLength(MAXIMOS_USUARIO.fono)]],
    correo: ['', [Validators.required, Validators.pattern(PATRON_CORREO), Validators.maxLength(MAXIMOS_USUARIO.correo)]],
    // No se envía para un administrador: alcanza a todas las ediciones.
    fkWorkshop: [null as number | null],
  });
  protected readonly minimos = MINIMOS_USUARIO;

  /** El formulario pregunta por la edición salvo cuando el alta es de administrador. */
  protected readonly rolElegido = toSignal(this.formulario.controls.rol.valueChanges, {
    initialValue: this.formulario.controls.rol.value,
  });

  private readonly edicionElegida = toSignal(this.formulario.controls.fkWorkshop.valueChanges, {
    initialValue: this.formulario.controls.fkWorkshop.value,
  });

  /** Si ya se intentó agregar: desde entonces se avisa de lo que falta. */
  protected readonly intentoDeAlta = signal(false);

  /** Un colaborador nace con su edición: es la de la organización en la que trabaja. */
  protected readonly faltaEdicionNueva = computed(
    () => errorEdicionUsuario({ rol: this.rolElegido() ?? 'expositor', fkWorkshop: this.edicionElegida() }) !== null,
  );

  constructor() {
    this.usuarios.cargar();
  }

  /** La búsqueda mira solo los nombres y apellidos y el correo, sin distinguir tildes. */
  protected readonly filtrados = computed(() => {
    const texto = normalizar(this.busqueda());
    if (!texto) return this.usuarios.lista();
    return this.usuarios.lista().filter(
      (u) => normalizar(u.nombreApellido).includes(texto) || normalizar(u.correo).includes(texto),
    );
  });

  protected readonly totalPaginas = computed(() =>
    Math.max(1, Math.ceil(this.filtrados().length / POR_PAGINA)),
  );

  /**
   * La página que se ve: la elegida, pero nunca más allá de la última. Si se
   * borran todas las cuentas de la última página, o la lista se acorta al
   * recargarla, la tabla pasa a la que ahora es la última en vez de quedarse
   * en una vacía.
   */
  protected readonly pagina = computed(() => Math.min(this.paginaElegida(), this.totalPaginas()));

  /** Qué dice la tabla cuando no tiene filas que enseñar. */
  protected readonly avisoSinFilas = computed(() => {
    if (this.usuarios.cargando() && !this.usuarios.lista().length) return 'Cargando usuarios…';
    const error = this.usuarios.errorDeCarga();
    if (error && !this.usuarios.lista().length) {
      return `${error.replace(/\.$/, '')}. Recarga la página para volver a intentarlo.`;
    }
    const busqueda = this.busqueda().trim();
    return busqueda ? `Sin resultados para «${busqueda}»` : 'Todavía no hay usuarios';
  });

  protected readonly visibles = computed(() => {
    const inicio = (this.pagina() - 1) * POR_PAGINA;
    return this.filtrados().slice(inicio, inicio + POR_PAGINA);
  });

  /**
   * Filas vacías, para que la tabla mida siempre diez y la paginación no
   * salte. Sin resultados, el aviso ocupa la primera.
   */
  protected readonly huecos = computed(() =>
    Array.from({ length: POR_PAGINA - Math.max(1, this.visibles().length) }),
  );

  protected readonly rango = computed(() => {
    const total = this.filtrados().length;
    if (!total) return '0 de 0';
    const inicio = (this.pagina() - 1) * POR_PAGINA + 1;
    const fin = Math.min(inicio + POR_PAGINA - 1, total);
    return `${inicio}–${fin} de ${total}`;
  });

  protected buscar(evento: Event): void {
    this.busqueda.set((evento.target as HTMLInputElement).value);
    this.paginaElegida.set(1);
  }

  protected cambiarPagina(delta: number): void {
    // Desde la que se ve, no desde la elegida: si esta quedó más allá de la
    // última, «atrás» debe llevar a la anterior a la que está en pantalla.
    this.paginaElegida.set(Math.min(this.totalPaginas(), Math.max(1, this.pagina() + delta)));
  }

  protected estaSeleccionado(id: number): boolean {
    return this.seleccionados().has(id);
  }

  protected alternarSeleccion(id: number): void {
    this.seleccionados.update((set) => {
      const copia = new Set(set);
      copia.has(id) ? copia.delete(id) : copia.add(id);
      return copia;
    });
  }

  // La propia cuenta queda fuera: no se puede borrar.
  protected readonly idsMarcables = computed(() =>
    this.visibles()
      .filter((u) => !this.esPropia(u))
      .map((u) => u.id),
  );

  protected readonly todosMarcados = computed(() => {
    const ids = this.idsMarcables();
    return ids.length > 0 && ids.every((id) => this.seleccionados().has(id));
  });

  protected readonly algunosMarcados = computed(
    () => !this.todosMarcados() && this.idsMarcables().some((id) => this.seleccionados().has(id)),
  );

  protected alternarTodos(): void {
    const ids = this.idsMarcables();
    const todos = this.todosMarcados();
    this.seleccionados.update((set) => {
      const copia = new Set(set);
      for (const id of ids) todos ? copia.delete(id) : copia.add(id);
      return copia;
    });
  }

  /** Pide confirmación antes de borrar: no se puede deshacer. */
  protected borrar(): void {
    const ids = [...this.seleccionados()];
    if (!ids.length) {
      this.aviso.open('Selecciona al menos un usuario', 'Cerrar', { duration: 2500 });
      return;
    }

    // La selección sobrevive a la búsqueda y a la paginación: puede haber
    // marcados que ya no están a la vista, así que la ventana dice a quién.
    const aBorrar = this.usuarios
      .lista()
      .filter((u) => this.seleccionados().has(u.id))
      .map((u) => `${u.nombreApellido} · ${u.correo}`);

    this.ventanas
      .open<DialogoConfirmacion, DatosConfirmacion, boolean>(DialogoConfirmacion, {
        data: {
          titulo: ids.length === 1 ? '¿Borrar este usuario?' : `¿Borrar ${ids.length} usuarios?`,
          mensaje:
            'No se puede deshacer. La cuenta de Auth0 no se borra, pero ya no servirá para entrar en la plataforma.',
          elementos: aBorrar,
          confirmar: 'Borrar',
        },
        width: 'min(560px, 94vw)',
      })
      .afterClosed()
      .subscribe((confirmado) => {
        if (confirmado) this.ejecutarBorrado(ids);
      });
  }

  private ejecutarBorrado(ids: number[]): void {
    this.usuarios.eliminar(ids).subscribe({
      next: ({ eliminados }) => {
        this.seleccionados.set(new Set());
        this.aviso.open(`${eliminados} usuario(s) eliminados`, 'Cerrar', { duration: 2500 });
      },
      error: (error: HttpErrorResponse) =>
        this.avisarError(error, 'No se pudieron eliminar los usuarios'),
    });
  }

  /**
   * La fila de quien mira: su rol y su cuenta no se cambian desde aquí, y no se
   * puede marcar para borrarla. El backend lo rechaza para que la plataforma no
   * se quede sin administrador.
   */
  protected esPropia(usuario: Usuario): boolean {
    return usuario.id === this.auth.usuario()?.id;
  }

  /**
   * Nombres y apellidos, rol, edición vinculada, teléfono y cuenta solo se
   * cambian con el modo edición activo, como el resto de la plataforma: fuera
   * de él la tabla es de solo lectura, y un clic de paso no le cambia nada a
   * nadie. El correo no se edita: es con el que la persona entra en Auth0.
   */
  protected readonly editando = computed(
    () => this.auth.editando() && this.auth.puede('usuarios.modificar'),
  );

  /**
   * Con el modo edición activo se apagan las casillas, «Borrar», «Exportar»
   * y «Nuevo Usuario» (con su formulario). En él, los cambios de la tabla
   * esperan a «Guardar cambios», y borrar o dar de alta van a la API en el
   * momento; exportar sacaría lo que hay en pantalla, cambios sin guardar
   * incluidos.
   */
  protected readonly accionesApagadas = computed(() => this.auth.editando());

  /** «Activar o Desactivar un usuario» es otra fila de la Tabla RBAC v13. */
  private readonly editandoCuentas = computed(
    () => this.auth.editando() && this.auth.puede('usuarios.activar'),
  );

  /** ¿Puede cambiar el rol de esta fila? El propio, nunca. */
  protected puedeCambiarRol(usuario: Usuario): boolean {
    return this.editando() && !this.esPropia(usuario);
  }

  /** ¿Puede activar o desactivar la cuenta de esta fila? La propia, nunca. */
  protected puedeCambiarEstado(usuario: Usuario): boolean {
    return this.editandoCuentas() && !this.esPropia(usuario);
  }

  /**
   * ¿Tiene sentido una edición vinculada en este rol? Delimita al organizador,
   * y a un tallerista o un expositor solo se le asignan talleres o
   * exposiciones de la suya. El administrador alcanza a todas.
   */
  protected tieneEdicion(rol: Rol | null): boolean {
    return rol !== null && rol !== 'administrador';
  }

  protected exportar(): void {
    this.usuarios.exportarCsv(this.filtrados(), (usuario) =>
      this.tieneEdicion(usuario.rol) ? this.nombreEdicion(usuario.fkWorkshop) : 'No aplica',
    );
  }

  /** Nombre de la edición vinculada, o un guion si no tiene ninguna. */
  protected nombreEdicion(fkWorkshop: number | null): string {
    if (fkWorkshop === null) return '—';
    return this.workshops.todasLasEdiciones().find((e) => e.id === fkWorkshop)?.titulo ?? '—';
  }

  // Todos los cambios de la tabla quedan en pantalla, pendientes: viajan con
  // «Guardar cambios», cuentan en su contador y «Descartar» los deshace.

  /** El nombre y apellido o el teléfono, tecla a tecla, como el resto del modo edición. */
  protected editarDato(usuario: Usuario, dato: DatoUsuario, valor: string): void {
    if (!this.editando()) return;
    this.usuarios.editar(usuario.id, { [dato]: valor });
  }

  /** Por qué no se podría guardar lo escrito en una celda: la resalta y lo dice al pasar encima. */
  protected errorDato(usuario: Usuario, dato: DatoUsuario): string | null {
    return errorDatoUsuario(dato, usuario[dato]);
  }

  /** Lo mismo con la edición vinculada: un colaborador no se queda sin ella. */
  protected errorEdicion(usuario: Usuario): string | null {
    return errorEdicionUsuario(usuario);
  }

  /**
   * Vincula a la persona con una edición. Delimita al organizador en la Tabla
   * RBAC v13 (sin edición vinculada no puede modificar ninguna), y a un
   * tallerista o un expositor solo se le asignan talleres o exposiciones de
   * la suya. Al administrador no se le pregunta.
   */
  protected cambiarEdicion(usuario: Usuario, fkWorkshop: number | null): void {
    if (!this.editando() || !this.tieneEdicion(usuario.rol)) return;
    this.usuarios.editar(usuario.id, { fkWorkshop });
  }

  /**
   * Desactivar corta el acceso sin borrar la fila. Es lo que procede con
   * quien tiene talleres o exposiciones a su nombre, que no se puede borrar.
   */
  protected alternarEstado(usuario: Usuario): void {
    if (!this.puedeCambiarEstado(usuario)) return;
    this.usuarios.editar(usuario.id, { estado: !usuario.estado });
  }

  /**
   * La edición vinculada se conserva al cambiar de rol, salvo al pasar a
   * administrador, como hace la API: en él sería un dato sin significado.
   */
  protected cambiarRol(usuario: Usuario, rol: Rol): void {
    if (!this.puedeCambiarRol(usuario)) return;
    this.usuarios.editar(usuario.id, this.tieneEdicion(rol) ? { rol } : { rol, fkWorkshop: null });
  }

  protected guardarNuevo(): void {
    if (this.accionesApagadas() || this.creando()) return;
    const datos = this.formulario.getRawValue();
    // `rol === null` lo cubre ya el validador; la comprobación es para TS.
    const { rol } = datos;
    this.intentoDeAlta.set(true);
    if (this.formulario.invalid || rol === null || this.faltaEdicionNueva()) {
      this.formulario.markAllAsTouched();
      return;
    }

    // Un teléfono vacío se omite: el backend exige seis caracteres si viene.
    const fono = datos.fono.trim();
    // Un administrador no tiene edición: si se eligió una antes de cambiar el
    // rol en el formulario, no se envía.
    const fkWorkshop = this.tieneEdicion(rol) ? datos.fkWorkshop : null;

    this.creando.set(true);
    this.usuarios.crear({ ...datos, rol, fono: fono || undefined, fkWorkshop })
      .pipe(finalize(() => this.creando.set(false)))
      .subscribe({
        next: (usuario) => {
          // Vuelve a los valores de partida: también sin rol.
          this.formulario.reset();
          this.intentoDeAlta.set(false);
          this.mostrarFormulario.set(false);
          this.enlaceContrasena.set(usuario.enlaceContrasena ?? '');
          this.aviso.open(
            usuario.enlaceContrasena
              ? 'Usuario creado, con su cuenta en Auth0'
              : 'Usuario creado solo en la base de datos: Auth0 no está configurado',
            'Cerrar',
            { duration: 4000 },
          );
        },
        error: (error: HttpErrorResponse) =>
          this.avisarError(error, 'No se pudo crear el usuario'),
      });
  }

  protected async copiarEnlace(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.enlaceContrasena());
      this.aviso.open('Enlace copiado', 'Cerrar', { duration: 2000 });
    } catch {
      this.aviso.open('Copia el enlace a mano: el navegador no lo permitió', 'Cerrar', {
        duration: 4000,
      });
    }
  }

  /** El equipo de la organización previa: solo un colaborador lo tiene. */
  protected nombreEquipo(usuario: Usuario): string {
    return usuario.equipo?.nombre ?? 'Sin equipo';
  }

  protected etiquetaRol(rol: Rol): string {
    return ROLES.find((r) => r.valor === rol)?.etiqueta ?? rol;
  }

  /** El backend envuelve sus errores: `{ exito, codigo, error: { mensaje } }`. */
  private avisarError(error: HttpErrorResponse, porDefecto: string): void {
    const mensaje = error.error?.error?.mensaje ?? porDefecto;
    this.aviso.open(mensaje, 'Cerrar', { duration: 5000 });
  }
}
