import { Component, LOCALE_ID, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Autenticacion } from '../../core/servicios/autenticacion';
import { Borrador } from '../../core/servicios/borrador';
import { Organizacion } from '../../core/servicios/organizacion';
import { esNoEncontrado, mensajeDeError } from '../../core/servicios/api';
import {
  ESTADOS_TAREA, ETIQUETAS_ESTADO_TAREA, EstadoTarea, MAXIMOS_TAREA, MINIMOS_TAREA, Tarea, esPlazoValido,
  estaAtrasada, progresoDe,
} from '../../core/modelos';
import { formatoEnChile, hoyEnChile, textoDeDia } from '../../core/utilidades/fechas';
import { CampoEditable } from '../../compartido/campo-editable/campo-editable';
import { Conversacion } from './conversacion';
import { ArchivosDelEquipo } from './archivos-equipo';

/**
 * El espacio de un equipo de la organización previa: su progreso, sus tareas
 * y quiénes lo forman.
 *
 * Toda la organización de la edición ve el título, el estado y el plazo de
 * cada tarea. El detalle —la descripción, el responsable, los integrantes—
 * solo lo ven sus colaboradores y quienes organizan la edición. Las tareas las
 * definen los organizadores con el modo edición («Guardar cambios»); su
 * estado y su responsable los cambian los colaboradores del equipo, al momento.
 */
@Component({
  selector: 'app-equipo-organizacion',
  imports: [
    RouterLink, MatButtonModule, MatIconModule, MatSelectModule, MatTooltipModule, CampoEditable, Conversacion,
    ArchivosDelEquipo,
  ],
  templateUrl: './equipo-organizacion.html',
  styleUrl: './equipo-organizacion.scss',
})
export class EquipoOrganizacion {
  /** De la ruta: `/organizacion/:edicion/equipos/:equipo`. */
  readonly edicion = input<string>('');
  readonly equipo = input<string>('');

  protected readonly auth = inject(Autenticacion);
  protected readonly borrador = inject(Borrador);
  private readonly organizacion = inject(Organizacion);
  private readonly aviso = inject(MatSnackBar);
  private readonly locale = inject(LOCALE_ID);

  protected readonly estados = ESTADOS_TAREA;
  protected readonly etiquetas = ETIQUETAS_ESTADO_TAREA;
  protected readonly minimos = MINIMOS_TAREA;
  protected readonly maximos = MAXIMOS_TAREA;
  protected readonly esPlazoValido = esPlazoValido;

  private readonly hoy = hoyEnChile();

  protected readonly workshopId = computed(() => Number(this.edicion()) || 0);
  protected readonly cargando = signal(true);
  protected readonly error = signal('');

  /** El equipo, si es de la edición de la ruta. */
  protected readonly actual = computed(() => {
    const equipo = this.organizacion.equipo(Number(this.equipo()));
    return equipo?.fkWorkshop === this.workshopId() ? equipo : undefined;
  });

  protected readonly tareas = computed(() => {
    const equipo = this.actual();
    return equipo ? this.organizacion.tareasDe(equipo.id) : [];
  });

  protected readonly progreso = computed(() => progresoDe(this.tareas(), this.hoy));

  /** Fila «Entrar al espacio de un equipo»: sus colaboradores y quienes organizan la edición. */
  protected readonly espacio = computed(() => {
    const equipo = this.actual();
    return !!equipo && this.auth.puedeEnEquipo('organizacion.espacio', equipo);
  });

  /** Fila «Definir las tareas de un equipo»: los organizadores, con el modo edición. */
  protected readonly define = computed(() => {
    const equipo = this.actual();
    return !!equipo && this.auth.editando() && this.auth.puedeEnEquipo('organizacion.tareas-definir', equipo);
  });

  /** Fila «Avanzar las tareas de un equipo»: sus colaboradores y quienes organizan la edición, sin modo edición. */
  protected readonly avanza = computed(() => {
    const equipo = this.actual();
    return !!equipo && this.auth.puedeEnEquipo('organizacion.tareas-avanzar', equipo);
  });

  /** Los hitos de la edición, a los que puede apuntar cada tarea. */
  protected readonly hitos = computed(() => this.organizacion.hitosDe(this.workshopId()));

  /** Solo con «Entrar al espacio»: si a quien mira lo sacan del equipo, deja de verlos al momento. */
  protected readonly integrantes = computed(() => {
    const equipo = this.actual();
    return equipo && this.espacio() ? this.organizacion.integrantesDe(equipo) : undefined;
  });

  protected readonly miembros = computed(() => {
    const equipo = this.actual();
    return equipo ? this.organizacion.miembrosDe(equipo) : 0;
  });

  protected readonly esPropio = computed(() => {
    const equipo = this.actual();
    return !!equipo && this.auth.equipoPropio() === equipo.id;
  });

  /** Las tareas con un cambio de estado o de responsable en camino: sus controles esperan. */
  protected readonly enCamino = signal<ReadonlySet<number>>(new Set());

  constructor() {
    effect(() => {
      const id = this.workshopId();
      untracked(() => void this.cargar(id));
    });
  }

  private async cargar(id: number): Promise<void> {
    this.error.set('');
    this.cargando.set(true);
    try {
      if (!id) throw new Error('No existe esa edición.');
      // Con el perfil al día: quién entra en el espacio del equipo depende de
      // en qué equipo está ahora quien mira, no de en cuál estaba al entrar.
      await Promise.all([this.organizacion.cargar(id), this.auth.actualizarPerfil()]);
    } catch (error) {
      this.error.set(esNoEncontrado(error)
        ? 'No formas parte de la organización de esa edición, o la edición no existe.'
        : mensajeDeError(error, 'No se pudo cargar el equipo.'));
    } finally {
      this.cargando.set(false);
    }
  }

  // ─── Lectura ──────────────────────────────────────────────────────────

  protected atrasada(tarea: Tarea): boolean {
    return estaAtrasada(tarea, this.hoy);
  }

  protected textoPlazo(dia: string): string {
    return dia ? textoDeDia(dia, "EEEE d 'de' MMMM", this.locale) : 'Sin plazo';
  }

  protected textoCompletada(instante: string): string {
    return formatoEnChile(instante, "d 'de' MMMM", this.locale);
  }

  protected nombreHito(id: number | null): string | null {
    return id === null ? null : (this.hitos().find((hito) => hito.id === id)?.titulo || null);
  }

  protected nombreResponsable(id: number | null | undefined): string {
    if (id == null) return 'Sin responsable';
    return this.integrantes()?.find((persona) => persona.id === id)?.nombreApellido ?? 'Sin responsable';
  }

  // ─── Avance (al momento) ──────────────────────────────────────────────

  protected cambiarEstado(tarea: Tarea, estado: EstadoTarea): void {
    void this.avanzar(tarea, { estado });
  }

  protected cambiarResponsable(tarea: Tarea, fkResponsable: number | null): void {
    void this.avanzar(tarea, { fkResponsable });
  }

  private async avanzar(tarea: Tarea, cambios: { estado?: EstadoTarea; fkResponsable?: number | null }): Promise<void> {
    if (this.enCamino().has(tarea.id)) return;
    this.enCamino.update((ids) => new Set(ids).add(tarea.id));
    try {
      await this.organizacion.avanzar(tarea, cambios);
    } catch (error) {
      this.aviso.open(mensajeDeError(error, 'No se pudo guardar el cambio de la tarea.'), 'Cerrar', { duration: 6000 });
      // Un 403: ya no es de este equipo. Con el perfil al día, los controles desaparecen.
      if (error instanceof HttpErrorResponse && error.status === 403) void this.auth.actualizarPerfil();
    } finally {
      this.enCamino.update((ids) => new Set([...ids].filter((id) => id !== tarea.id)));
    }
  }

  // ─── Definición (modo edición) ────────────────────────────────────────

  protected agregarTarea(): void {
    const equipo = this.actual();
    if (equipo) this.organizacion.agregarTarea(equipo.id);
  }

  protected cambiarTitulo(tarea: Tarea, valor: string): void {
    this.organizacion.actualizarTarea(tarea.id, { titulo: valor });
  }

  /** La descripción es opcional: vacía, se guarda como nula. */
  protected cambiarDescripcion(tarea: Tarea, valor: string): void {
    this.organizacion.actualizarTarea(tarea.id, { descripcion: valor.trim() ? valor : null });
  }

  /**
   * El campo de fecha da un valor completo con cada cifra del año que se
   * teclea (2, 20, 202…): solo se toma un día que la API aceptaría, o el
   * campo vacío, que deja la tarea sin plazo y resaltada.
   */
  protected cambiarPlazo(tarea: Tarea, valor: string): void {
    if (!valor || esPlazoValido(valor)) this.organizacion.actualizarTarea(tarea.id, { plazo: valor });
  }

  /** Al salir con un año a medio escribir, el campo vuelve al último plazo válido. */
  protected alSalirDelPlazo(tarea: Tarea, campo: HTMLInputElement): void {
    if (campo.value && !esPlazoValido(campo.value)) campo.value = tarea.plazo;
  }

  protected cambiarHito(tarea: Tarea, fkHito: number | null): void {
    this.organizacion.actualizarTarea(tarea.id, { fkHito });
  }

  protected quitarTarea(tarea: Tarea): void {
    this.organizacion.quitarTarea(tarea.id);
  }
}
