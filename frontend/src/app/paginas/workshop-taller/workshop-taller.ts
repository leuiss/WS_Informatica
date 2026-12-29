import { Component, LOCALE_ID, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Autenticacion } from '../../core/servicios/autenticacion';
import { Borrador } from '../../core/servicios/borrador';
import { Inscripciones } from '../../core/servicios/inscripciones';
import { Documentos } from '../../core/servicios/documentos';
import { Workshops } from '../../core/servicios/workshops';
import { ArchivosProtegidos } from '../../core/servicios/archivos-protegidos';
import { mensajeDeError } from '../../core/servicios/api';
import {
  Archivo, ETIQUETAS_OCUPACION, InscripcionDeTaller, aceptarDe, etiquetaRequisitos, MAXIMOS_TALLER, MAXIMO_CUPOS,
  errorCupo, textoDePeso,
} from '../../core/modelos';
import { LARGO_FONO, MAXIMO_CORREO, errorCorreo, errorFono } from '../../core/utilidades/contacto';
import { descargarCsv } from '../../core/utilidades/csv';
import { formatoEnChile } from '../../core/utilidades/fechas';
import { normalizar } from '../../core/utilidades/texto';
import { CampoEditable } from '../../compartido/campo-editable/campo-editable';
import { TarjetaTaller } from '../../compartido/tarjeta-taller/tarjeta-taller';
import { Encabezado2 } from '../../compartido/encabezado-2/encabezado-2';
import { DescargaArchivo } from '../../compartido/archivo-protegido/archivo-protegido';
import {
  DatosInscripcionTaller, InscripcionTallerDialogo, TITULO_INSCRIPCION_TALLER,
} from './inscripcion-taller';

/**
 * Página de un taller: su tarjeta del listado —sin el panel de cupos, que
 * aquí tiene el suyo—, los requisitos, los cupos con la inscripción, los
 * documentos y el contacto. Es el único sitio donde inscribirse.
 */
@Component({
  selector: 'app-workshop-taller',
  imports: [
    RouterLink, FormsModule, MatButtonModule, MatIconModule, MatTooltipModule,
    CampoEditable, TarjetaTaller, Encabezado2, DescargaArchivo,
  ],
  templateUrl: './workshop-taller.html',
  styleUrl: './workshop-taller.scss',
})
export class WorkshopTaller {
  readonly id = input<string>('');

  protected readonly auth = inject(Autenticacion);
  private readonly servicio = inject(Workshops);
  private readonly borrador = inject(Borrador);
  private readonly inscripcionesServicio = inject(Inscripciones);
  private readonly documentos = inject(Documentos);
  private readonly archivos = inject(ArchivosProtegidos);
  private readonly aviso = inject(MatSnackBar);
  private readonly ventanas = inject(MatDialog);
  private readonly locale = inject(LOCALE_ID);

  protected readonly textoDePeso = textoDePeso;
  /** El contacto es opcional, pero lo escrito tiene que servir: lo cuenta el guardado. */
  protected readonly errorCorreo = errorCorreo;
  protected readonly errorFono = errorFono;
  protected readonly maximoFono = LARGO_FONO.maximo;
  protected readonly maximoCorreo = MAXIMO_CORREO;
  protected readonly maximoRequisitos = MAXIMOS_TALLER.requisitos;
  protected readonly maximoCupos = MAXIMO_CUPOS;
  /** Los tipos de documento que admite la API, para el diálogo de «Subir Documentos». */
  protected readonly aceptarDocumentos = aceptarDe('documento');

  protected readonly cargando = signal(true);

  protected readonly taller = computed(() => this.servicio.tallerPorId(Number(this.id())));

  protected readonly documentosProtegidos = computed(() => !this.archivos.esPublico(this.taller()?.fkWorkshop));

  /** A qué edición vuelve el enlace; sin enlace si esa edición no se puede ver. */
  protected readonly rutaVolver = computed(() => {
    const slug = this.servicio.obtenerPorId(this.taller()?.fkWorkshop ?? 0)?.slug;
    return slug ? ['/workshop', slug] : null;
  });

  /** Los documentos guardados que se ven: sin los que la «X» marcó para borrar. */
  protected readonly documentosGuardados = computed(() => {
    const taller = this.taller();
    return taller ? this.documentos.visibles('talleres', taller.id, taller.documentos) : [];
  });

  /** Los elegidos con «Subir Documentos», que se suben al guardar. */
  protected readonly documentosPorSubir = computed(() => {
    const taller = this.taller();
    return taller ? this.documentos.porSubir('talleres', taller.id) : [];
  });

  /** Cuántos y cuánto pesan, como quedarán al guardar. */
  protected readonly totalDocumentos = computed(
    () => this.documentosGuardados().length + this.documentosPorSubir().length,
  );
  protected readonly pesoTotal = computed(() =>
    textoDePeso(
      this.documentosGuardados().reduce((suma, d) => suma + d.pesoBytes, 0) +
        this.documentosPorSubir().reduce((suma, d) => suma + d.archivo.size, 0),
    ),
  );

  /** Correo y teléfono, cada uno en su píldora; sin ninguno, «No especificado». */
  protected readonly contacto = computed(() => {
    const taller = this.taller();
    return [taller?.correo, taller?.fono].filter((dato): dato is string => !!dato);
  });

  constructor() {
    effect(() => {
      const id = Number(this.id());
      untracked(() => void this.cargar(id));
    });

    effect(() => {
      const id = Number(this.id());
      const puede = this.puedeVerInscripciones();
      untracked(() => {
        if (puede) void this.cargarInscripciones(id);
        else this.inscripciones.set([]);
      });
    });

    // El selector de asignación necesita las cuentas: se piden solo a quien
    // puede asignar (la API no se las da al tallerista).
    effect(() => {
      if (this.puedeAsignarTallerista()) untracked(() => this.servicio.cargarPersonas());
    });

    // Al salir del modo edición se cierra el editor del cupo: si no, al volver
    // a entrar seguiría abierto.
    effect(() => {
      if (!this.editando()) untracked(() => this.editandoCupos.set(false));
    });

    // Y al terminar «Guardar cambios» con el cupo ya guardado: no le queda
    // nada que enseñar. Si el guardado falló por él, sigue abierto con su
    // aviso. Se mira el paso de guardando a no guardando, no el valor: si no,
    // escribir de nuevo la cifra original lo cerraría a mitad de teclear.
    let guardandoAntes = false;
    effect(() => {
      const guardando = this.borrador.guardando();
      untracked(() => {
        if (guardandoAntes && !guardando && !this.cupoPendiente()) this.editandoCupos.set(false);
        guardandoAntes = guardando;
      });
    });
  }

  private async cargar(id: number): Promise<void> {
    this.cargando.set(true);
    try {
      await this.servicio.cargarTaller(id);
    } catch (error) {
      this.aviso.open(mensajeDeError(error, 'No se pudo cargar el taller'), 'Cerrar', { duration: 5000 });
    } finally {
      this.cargando.set(false);
    }
  }

  // ─── Edición ──────────────────────────────────────────────────────────

  /**
   * Quién lleva este taller: los organizadores de su edición, que lo crearon,
   * y —si está asignado a una cuenta— esa persona, que es quien lo dicta. Es
   * también el permiso que pide la API para los cupos y las inscripciones.
   */
  protected readonly puedeModificar = computed(() => {
    const taller = this.taller();
    return !!taller &&
      this.auth.puedeEditarActividad('tallerista.modificar', taller.fkWorkshop, taller.fkTallerista);
  });

  /** Subir su material: la fila «archivos» de la tabla, aparte de la ficha. */
  protected readonly puedeSubirDocumentos = computed(() => {
    const taller = this.taller();
    return !!taller &&
      this.auth.puedeEditarActividad('tallerista.archivos', taller.fkWorkshop, taller.fkTallerista);
  });

  /**
   * Todo lo que gestiona el taller —la ficha, «Modificar Cupos», abrir o
   * cerrar las inscripciones y «Subir Documentos»— aparece solo con el modo
   * edición, y todo espera a «Guardar cambios».
   */
  protected readonly editando = computed(() => this.auth.editando() && this.puedeModificar());

  /** «Subir Documentos» y quitar los subidos: la fila de archivos, en modo edición. */
  protected readonly editandoDocumentos = computed(
    () => this.auth.editando() && this.puedeSubirDocumentos(),
  );

  /**
   * El selector «Asignado a» de la tarjeta, como en el listado de la edición:
   * «Asignar un tallerista a un taller» es fila propia de la Tabla RBAC v13, y
   * el tallerista asignado, que también edita aquí, no la tiene.
   */
  protected readonly puedeAsignarTallerista = computed(() => {
    const taller = this.taller();
    return this.editando() && !!taller && this.auth.puedeEn('tallerista.asignar', taller.fkWorkshop);
  });

  /** Solo las cuentas de tallerista vinculadas a la edición del taller, como exige la API. */
  protected readonly talleristas = computed(() =>
    this.servicio.personasConRol('tallerista', this.taller()?.fkWorkshop),
  );

  /** Queda pendiente, como en el listado: se aplica con «Guardar cambios». */
  protected asignarTallerista(cuenta: number | null): void {
    const taller = this.taller();
    if (taller) this.servicio.asignar('talleres', taller.id, cuenta);
  }

  /** Lo de la tarjeta lo edita ella; aquí, requisitos y contacto. */
  protected actualizar(campo: 'requisitos' | 'correo' | 'fono', valor: string): void {
    const taller = this.taller();
    // Vacío vuelve a «No especificado»: se guarda como nulo, no como texto vacío.
    if (taller) this.servicio.actualizarTaller(taller.id, { [campo]: valor || null });
  }

  // ─── Documentos ───────────────────────────────────────────────────────
  // Subir y quitar quedan pendientes en `Documentos` hasta «Guardar cambios».

  /**
   * Los archivos elegidos quedan en la lista, por subir; no se sube nada aún.
   * Los que repiten el nombre de uno de la lista no entran, y se avisa.
   */
  protected alElegir(evento: Event): void {
    const entrada = evento.target as HTMLInputElement;
    const archivos = Array.from(entrada.files ?? []);
    // Se limpia: si no, elegir el mismo archivo otra vez no dispararía el evento.
    entrada.value = '';
    const taller = this.taller();
    if (!archivos.length || !taller) return;
    const mensaje = this.documentos.agregar('talleres', taller.id, archivos, taller.documentos);
    if (mensaje) this.aviso.open(mensaje, 'Cerrar', { duration: 6000 });
  }

  /** La «X» de un documento guardado: se borra al guardar, tras confirmarlo. */
  protected quitarDocumento(documento: Archivo): void {
    const taller = this.taller();
    if (taller) this.documentos.quitarGuardado('talleres', taller.id, documento);
  }

  /** La «X» de uno por subir: sale de la lista, y no se sube. */
  protected quitarPorSubir(id: number): void {
    const taller = this.taller();
    if (taller) this.documentos.quitarPorSubir('talleres', taller.id, id);
  }

  /** Solo los guardados: lo que está por subir todavía no existe en el servidor. */
  protected descargarTodo(): Promise<void> {
    return this.archivos
      .descargarVarios(this.documentosGuardados(), this.documentosProtegidos())
      .catch(() => this.aviso.open('No se pudieron descargar los documentos', 'Cerrar', { duration: 5000 }))
      .then(() => undefined);
  }

  // ─── Cupos e inscripciones ────────────────────────────────────────────

  /**
   * El editor del cupo: «Modificar Cupos» cambia los dos botones por el campo
   * y «Cancelar». No hay «Guardar»: lo escrito es un cambio pendiente más, que
   * suma a la barra y viaja con «Guardar cambios» (y «Descartar» lo deshace).
   */
  protected readonly editandoCupos = signal(false);

  /** Por qué no sirve el cupo escrito, o `null`: lo resalta y no deja guardar. */
  protected readonly errorDelCupo = computed(() => {
    const taller = this.taller();
    return taller ? errorCupo(taller) : null;
  });

  /** ¿El cupo en pantalla difiere del guardado? */
  private readonly cupoPendiente = computed(() => {
    const taller = this.taller();
    return !!taller && taller.maxCupos !== this.servicio.tallerConfirmado(taller.id)?.maxCupos;
  });

  protected abrirEdicionCupos(): void {
    this.editandoCupos.set(true);
  }

  /** Cada cifra tecleada cambia el cupo en pantalla; vacío queda en `null`, que no sirve. */
  protected cambiarCupo(valor: number | null): void {
    const taller = this.taller();
    if (taller) this.servicio.actualizarTaller(taller.id, { maxCupos: valor as number });
  }

  /** Intro cierra el editor y deja el cupo pendiente, salvo que no sirva. */
  protected cerrarEdicionCupos(): void {
    if (!this.errorDelCupo()) this.editandoCupos.set(false);
  }

  /** Vuelve al cupo guardado y cierra el editor. */
  protected cancelarEdicionCupos(): void {
    const taller = this.taller();
    const confirmado = taller && this.servicio.tallerConfirmado(taller.id);
    if (taller && confirmado) this.servicio.actualizarTaller(taller.id, { maxCupos: confirmado.maxCupos });
    this.editandoCupos.set(false);
  }

  /**
   * «Cerrar Inscripciones» / «Abrir Inscripciones», como el de la cabecera de
   * una edición: cambia `talleres.estado` en pantalla y se aplica al guardar,
   * sumando un cambio a la barra. Mientras, la inscripción de abajo ya se ve
   * como quedará. Mismo permiso que los cupos: es cosa de quien lleva el taller.
   */
  protected alternarInscripciones(): void {
    const taller = this.taller();
    if (taller) this.servicio.actualizarTaller(taller.id, { estado: !taller.estado });
  }

  protected readonly lleno = computed(() => {
    const taller = this.taller();
    return !!taller && taller.inscritos >= taller.maxCupos;
  });

  protected readonly inscripcionDesactivada = computed(() => this.lleno() || this.auth.editando());

  protected readonly puedeVerInscripciones = computed(() => {
    const taller = this.taller();
    return !!taller &&
      this.auth.puedeEditarActividad('tallerista.inscripciones', taller.fkWorkshop, taller.fkTallerista);
  });

  protected inscribirse(): void {
    const taller = this.taller();
    if (!taller || this.inscripcionDesactivada()) return;
    this.ventanas.open<InscripcionTallerDialogo, DatosInscripcionTaller>(InscripcionTallerDialogo, {
      data: { tallerId: taller.id, titulo: taller.titulo, fecha: taller.fecha, lugar: taller.lugar },
      width: '680px',
      maxWidth: 'calc(100vw - 32px)',
      panelClass: 'ws-dialogo-inscripcion',
      ariaLabelledBy: TITULO_INSCRIPCION_TALLER,
      autoFocus: 'dialog',
    }).afterClosed().subscribe(() => {
      if (this.puedeVerInscripciones()) void this.cargarInscripciones(taller.id);
    });
  }

  protected readonly ocupaciones = ETIQUETAS_OCUPACION;
  protected readonly etiquetaRequisitos = etiquetaRequisitos;
  protected readonly inscripciones = signal<InscripcionDeTaller[]>([]);
  protected readonly cargandoInscripciones = signal(false);
  protected readonly errorInscripciones = signal<string | null>(null);
  protected readonly busquedaInscripciones = signal('');

  private async cargarInscripciones(id: number): Promise<void> {
    this.cargandoInscripciones.set(true);
    this.errorInscripciones.set(null);
    try {
      this.inscripciones.set(await this.servicio.inscripcionesDeTaller(id));
    } catch (error) {
      this.inscripciones.set([]);
      this.errorInscripciones.set(mensajeDeError(error, 'No se pudieron cargar las inscripciones del taller'));
    } finally {
      this.cargandoInscripciones.set(false);
    }
  }

  protected readonly inscripcionesVisibles = computed(() => {
    const fuera = this.inscripcionesServicio.fueraDeTaller();
    return this.inscripciones().filter((i) => !fuera.has(i.id));
  });

  protected readonly puedeEliminarInscripciones = computed(
    () => this.auth.editando() && this.auth.puede('tallerista.inscripciones-eliminar'),
  );

  protected readonly guardando = this.borrador.guardando;

  protected quitarInscripcion(inscripcion: InscripcionDeTaller): void {
    const taller = this.taller();
    if (taller) this.inscripcionesServicio.quitarDeTaller(taller, inscripcion);
  }

  protected readonly inscripcionesFiltradas = computed(() => {
    const texto = normalizar(this.busquedaInscripciones());
    if (!texto) return this.inscripcionesVisibles();
    return this.inscripcionesVisibles().filter(
      (i) => normalizar(i.nombreApellido).includes(texto) || normalizar(i.correo).includes(texto),
    );
  });

  protected buscarInscripcion(evento: Event): void {
    this.busquedaInscripciones.set((evento.target as HTMLInputElement).value);
  }

  protected fechaInscripcion(inscripcion: InscripcionDeTaller): string {
    return formatoEnChile(inscripcion.fechaInscrito, 'd MMM y', this.locale).replace('.', '');
  }

  protected horaInscripcion(inscripcion: InscripcionDeTaller): string {
    return formatoEnChile(inscripcion.fechaInscrito, 'HH:mm', this.locale);
  }

  protected partesCorreo(correo: string): { usuario: string; dominio: string } {
    const arroba = correo.lastIndexOf('@');
    return arroba > 0
      ? { usuario: correo.slice(0, arroba), dominio: correo.slice(arroba) }
      : { usuario: correo, dominio: '' };
  }

  protected exportarInscripciones(): void {
    descargarCsv(
      `inscripciones-taller-${this.id()}.csv`,
      ['Nombre y apellido', 'Edad', 'Género', 'Ocupación', 'Requisitos', 'Correo', 'WhatsApp', 'Fecha de inscripción'],
      this.inscripcionesFiltradas().map((i) => [
        i.nombreApellido, i.edad, i.genero, this.ocupaciones[i.ocupacion],
        i.cumpleRequisitos === null ? null : etiquetaRequisitos(i.cumpleRequisitos), i.correo, i.fono,
        formatoEnChile(i.fechaInscrito, 'dd-MM-yyyy HH:mm', this.locale),
      ]),
    );
  }
}
