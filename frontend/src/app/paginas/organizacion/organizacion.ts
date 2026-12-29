import { Component, LOCALE_ID, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Autenticacion } from '../../core/servicios/autenticacion';
import { Borrador } from '../../core/servicios/borrador';
import { Organizacion } from '../../core/servicios/organizacion';
import { Workshops } from '../../core/servicios/workshops';
import { esNoEncontrado, mensajeDeError } from '../../core/servicios/api';
import {
  Equipo, Hito, MAXIMOS_EQUIPO, MAXIMOS_HITO, MAXIMO_EQUIPOS, MAXIMO_HITOS, MINIMOS_EQUIPO, MINIMOS_HITO, Progreso,
  ProgresoHito, alcanceDe, esPlazoValido, etiquetaEdicion, progresoDe, progresoDeHito,
} from '../../core/modelos';
import { formatoEnChile, hoyEnChile, textoDeDia } from '../../core/utilidades/fechas';
import { CampoEditable } from '../../compartido/campo-editable/campo-editable';
import {
  DatosConfirmacion, DialogoConfirmacion,
} from '../../compartido/dialogo-confirmacion/dialogo-confirmacion';
import { Conversacion } from './conversacion';

/**
 * El tablero de la organización previa de una edición: el progreso global, el
 * de cada uno de sus equipos y quién está en cada uno. Lo ven todos los de su
 * organización —colaboradores, organizadores y el administrador—; el público,
 * nunca.
 *
 * Con el modo edición, los organizadores crean, renombran y quitan equipos, y
 * ponen a cada colaborador en el suyo: todo espera a «Guardar cambios». Las
 * tareas de cada equipo están en su propia página (`EquipoOrganizacion`).
 */
@Component({
  selector: 'app-organizacion',
  imports: [
    RouterLink, MatButtonModule, MatIconModule, MatSelectModule, MatTooltipModule, CampoEditable, Conversacion,
  ],
  templateUrl: './organizacion.html',
  styleUrl: './organizacion.scss',
})
export class OrganizacionPagina {
  /** La edición, de la ruta (`/organizacion/:edicion`). */
  readonly edicion = input<string>('');

  protected readonly auth = inject(Autenticacion);
  protected readonly organizacion = inject(Organizacion);
  protected readonly workshops = inject(Workshops);
  protected readonly borrador = inject(Borrador);
  private readonly router = inject(Router);
  private readonly locale = inject(LOCALE_ID);
  private readonly aviso = inject(MatSnackBar);
  private readonly ventanas = inject(MatDialog);

  protected readonly maximoEquipos = MAXIMO_EQUIPOS;
  protected readonly maximoHitos = MAXIMO_HITOS;
  protected readonly minimos = MINIMOS_EQUIPO;
  protected readonly maximos = MAXIMOS_EQUIPO;
  protected readonly minimosHito = MINIMOS_HITO;
  protected readonly maximosHito = MAXIMOS_HITO;
  protected readonly esPlazoValido = esPlazoValido;
  protected readonly etiquetaEdicion = etiquetaEdicion;

  /** Hoy en Chile, para saber qué está atrasado. */
  private readonly hoy = hoyEnChile();

  protected readonly workshopId = computed(() => Number(this.edicion()) || 0);
  protected readonly datos = computed(() => this.organizacion.edicion(this.workshopId()));
  protected readonly cargando = signal(true);
  protected readonly error = signal('');

  protected readonly equipos = computed(() => this.organizacion.equiposDe(this.workshopId()));
  protected readonly global = computed(() =>
    progresoDe(this.organizacion.tareasDeEdicion(this.workshopId()), this.hoy));
  protected readonly progresos = computed(() => new Map<number, Progreso>(
    this.equipos().map((equipo) => [equipo.id, progresoDe(this.organizacion.tareasDe(equipo.id), this.hoy)]),
  ));

  /** Fila «Crear, editar y borrar equipos, y asignarles colaboradores»: en modo edición. */
  protected readonly gestiona = computed(
    () => this.auth.editando() && this.auth.puedeEn('organizacion.equipos', this.workshopId()),
  );

  protected readonly hitos = computed(() => this.organizacion.hitosDe(this.workshopId()));
  protected readonly progresosHitos = computed(() => {
    const tareas = this.organizacion.tareasDeEdicion(this.workshopId());
    return new Map<number, ProgresoHito>(this.hitos().map((hito) => [hito.id, progresoDeHito(hito, tareas, this.hoy)]));
  });

  /** Fila «Gestionar los hitos globales»: en modo edición. */
  protected readonly gestionaHitos = computed(
    () => this.auth.editando() && this.auth.puedeEn('organizacion.hitos', this.workshopId()),
  );

  /**
   * Copiar la organización de otra edición: con el modo edición, y solo en una
   * vacía, sin equipos ni hitos, como exige la API.
   */
  protected readonly puedeCopiar = computed(
    () => this.gestiona() && this.gestionaHitos() && !this.equipos().length && !this.hitos().length,
  );
  protected readonly otrasEdiciones = computed(
    () => this.workshops.todasLasEdiciones().filter((otra) => otra.id !== this.workshopId()),
  );
  protected readonly copiaDesde = signal<number | null>(null);
  protected readonly copiando = signal(false);

  protected readonly colaboradores = computed(() => this.organizacion.colaboradoresDe(this.workshopId()));
  /** Los colaboradores de la edición solo llegan a quien los asigna. */
  protected readonly veColaboradores = computed(() => !!this.datos()?.conColaboradores);

  /** El administrador alcanza a todas las ediciones: elige cuál ver. */
  protected readonly eligeEdicion = computed(() => {
    const rol = this.auth.rol();
    return rol !== null && alcanceDe(rol, 'organizacion.ver') === 'todo';
  });

  /** «Viernes 17 de noviembre de 2026»: el día del evento, en la bajada. */
  protected readonly diaDelEvento = computed(() => {
    const fecha = this.datos()?.fecha;
    return fecha ? formatoEnChile(fecha, "EEEE d 'de' MMMM 'de' y", this.locale) : '';
  });

  constructor() {
    effect(() => {
      const id = this.workshopId();
      untracked(() => void this.cargar(id));
    });
  }

  private async cargar(id: number): Promise<void> {
    this.error.set('');
    if (!id) {
      this.error.set('No existe esa edición.');
      this.cargando.set(false);
      return;
    }
    this.cargando.set(true);
    try {
      // Con el perfil al día: si a quien mira lo pusieron en un equipo (o lo
      // sacaron) desde que inició sesión, el tablero ya lo dice.
      await Promise.all([this.organizacion.cargar(id), this.auth.actualizarPerfil()]);
    } catch (error) {
      this.error.set(esNoEncontrado(error)
        ? 'No formas parte de la organización de esa edición, o la edición no existe.'
        : mensajeDeError(error, 'No se pudo cargar la organización.'));
    } finally {
      this.cargando.set(false);
    }
  }

  protected cambiarEdicion(id: number): void {
    void this.router.navigate(['/organizacion', id]);
  }

  protected esPropio(equipo: Equipo): boolean {
    return this.auth.equipoPropio() === equipo.id;
  }

  protected textoPlazo(dia: string): string {
    return textoDeDia(dia, "d 'de' MMMM", this.locale);
  }

  protected nombreEquipo(id: number | null): string {
    if (id === null) return 'Sin equipo';
    return this.equipos().find((equipo) => equipo.id === id)?.nombre || 'Equipo sin nombre';
  }

  // ─── Modo edición ─────────────────────────────────────────────────────

  protected agregarEquipo(): void {
    if (this.equipos().length < MAXIMO_EQUIPOS) this.organizacion.agregarEquipo(this.workshopId());
  }

  /** La descripción es opcional: vacía, se guarda como nula. */
  protected cambiarDescripcion(equipo: Equipo, valor: string): void {
    this.organizacion.actualizarEquipo(equipo.id, { descripcion: valor.trim() ? valor : null });
  }

  // ─── Hitos (modo edición) ─────────────────────────────────────────────

  protected agregarHito(): void {
    if (this.hitos().length < MAXIMO_HITOS) this.organizacion.agregarHito(this.workshopId());
  }

  protected cambiarDescripcionHito(hito: Hito, valor: string): void {
    this.organizacion.actualizarHito(hito.id, { descripcion: valor.trim() ? valor : null });
  }

  /**
   * Como el plazo de una tarea: el campo da un valor con cada cifra del año
   * tecleada, y solo se toma un día que la API aceptaría (o el campo vacío).
   */
  protected cambiarFechaHito(hito: Hito, valor: string): void {
    if (!valor || esPlazoValido(valor)) this.organizacion.actualizarHito(hito.id, { fecha: valor });
  }

  protected alSalirDeFechaHito(hito: Hito, campo: HTMLInputElement): void {
    if (campo.value && !esPlazoValido(campo.value)) campo.value = hito.fecha;
  }

  /** «Cumplido», «Vencido», «Sin tareas» o el porcentaje: cómo va un hito, en una palabra. */
  protected estadoHito(avance: ProgresoHito): string {
    if (avance.cumplido) return 'Cumplido';
    if (avance.vencido) return 'Vencido';
    return avance.total ? `${avance.porcentaje}%` : 'Sin tareas';
  }

  // ─── Copiar la organización de otra edición ───────────────────────────

  protected async copiar(): Promise<void> {
    const desde = this.copiaDesde();
    const origen = this.otrasEdiciones().find((otra) => otra.id === desde);
    if (!origen || this.copiando()) return;

    const confirmado = await firstValueFrom(this.ventanas.open<DialogoConfirmacion, DatosConfirmacion, boolean>(
      DialogoConfirmacion,
      {
        data: {
          titulo: `¿Copiar la organización de «${etiquetaEdicion(origen)}»?`,
          mensaje:
            'Se copian al momento sus equipos, sus tareas y sus hitos, con las fechas movidas tanto como el día ' +
            'del evento. Las tareas empiezan pendientes y sin responsable, y los colaboradores no se copian.',
          confirmar: 'Copiar',
        },
        width: 'min(560px, 94vw)',
      },
    ).afterClosed());
    if (!confirmado) return;

    this.copiando.set(true);
    try {
      const copiado = await this.organizacion.copiar(this.workshopId(), origen.id);
      this.aviso.open(
        `Copiados ${copiado.equipos} equipo(s), ${copiado.tareas} tarea(s) y ${copiado.hitos} hito(s)`,
        'Cerrar', { duration: 4000 },
      );
    } catch (error) {
      this.aviso.open(mensajeDeError(error, 'No se pudo copiar la organización.'), 'Cerrar', { duration: 6000 });
    } finally {
      this.copiando.set(false);
    }
  }
}
