import { Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Autenticacion } from '../../core/servicios/autenticacion';
import { Workshops } from '../../core/servicios/workshops';
import { Medios } from '../../core/servicios/medios';
import { Documentos } from '../../core/servicios/documentos';
import { ArchivosProtegidos } from '../../core/servicios/archivos-protegidos';
import { mensajeDeError } from '../../core/servicios/api';
import {
  Archivo, MAXIMOS_EXPOSICION, MINIMOS_EXPOSICION, aceptarDe, textoDePeso,
} from '../../core/modelos';
import { LARGO_FONO, MAXIMO_CORREO, errorCorreo, errorFono } from '../../core/utilidades/contacto';
import { CampoEditable } from '../../compartido/campo-editable/campo-editable';
import { MarcoMedio } from '../../compartido/marco-medio/marco-medio';
import { Encabezado2 } from '../../compartido/encabezado-2/encabezado-2';
import { DescargaArchivo } from '../../compartido/archivo-protegido/archivo-protegido';
import { SalaVivo } from './sala-vivo';
import { EstrellaVivo } from './estrella-vivo';
import { EstadoSala } from './estado-sala';

/**
 * Página de una exposición: una tarjeta con la foto —o las dos, si la dan dos
 * personas—, el título, el expositor y su organización, el pequeño contexto
 * (`descripcion`), los temas y el contacto, y debajo sus documentos y, a su
 * izquierda, las preguntas de la sala en vivo (`SalaVivo`). La estrella de la
 * sala va en la esquina de la tarjeta (`EstrellaVivo`).
 */
@Component({
  selector: 'app-workshop-exposicion',
  imports: [
    RouterLink, MatButtonModule, MatIconModule, MatSelectModule, MatTooltipModule,
    CampoEditable, MarcoMedio, Encabezado2, DescargaArchivo, SalaVivo, EstrellaVivo,
  ],
  // La sala en vivo de esta exposición, compartida por la estrella y el panel.
  providers: [EstadoSala],
  templateUrl: './workshop-exposicion.html',
  styleUrl: './workshop-exposicion.scss',
})
export class WorkshopExposicion {
  readonly id = input<string>('');

  protected readonly auth = inject(Autenticacion);
  private readonly servicio = inject(Workshops);
  private readonly medios = inject(Medios);
  private readonly documentos = inject(Documentos);
  private readonly archivos = inject(ArchivosProtegidos);
  private readonly aviso = inject(MatSnackBar);
  protected readonly estadoSala = inject(EstadoSala);

  protected readonly textoDePeso = textoDePeso;
  /** Los mismos mínimos que cuenta el guardado: lo resaltado es lo que bloquea. */
  protected readonly minimos = MINIMOS_EXPOSICION;
  protected readonly maximos = MAXIMOS_EXPOSICION;
  /** El contacto es opcional, pero lo escrito tiene que servir: lo cuenta el guardado. */
  protected readonly errorCorreo = errorCorreo;
  protected readonly errorFono = errorFono;
  protected readonly maximoFono = LARGO_FONO.maximo;
  protected readonly maximoCorreo = MAXIMO_CORREO;
  /** Los tipos de documento que admite la API, para el diálogo de «Subir Documentos». */
  protected readonly aceptarDocumentos = aceptarDe('documento');

  protected readonly cargando = signal(true);

  protected readonly exposicion = computed(() => this.servicio.exposicionPorId(Number(this.id())));

  protected readonly documentosProtegidos = computed(
    () => !this.archivos.esPublico(this.exposicion()?.fkWorkshop),
  );

  /**
   * Fotos fuera de edición: una, o dos si la exposición la dan dos personas.
   * Es solo visual: el encargado sigue siendo una cuenta (`fkExpositor`).
   */
  protected readonly fotosVisibles = computed(() => {
    const base = `exposicion.${Number(this.id())}`;
    return this.medios.fotosVisibles([`${base}.foto`, `${base}.foto2`]);
  });

  /** A qué edición vuelve el enlace; sin enlace si esa edición no se puede ver. */
  protected readonly rutaVolver = computed(() => {
    const slug = this.servicio.obtenerPorId(this.exposicion()?.fkWorkshop ?? 0)?.slug;
    return slug ? ['/workshop', slug] : null;
  });

  /** Los documentos guardados que se ven: sin los que la «X» marcó para borrar. */
  protected readonly documentosGuardados = computed(() => {
    const exposicion = this.exposicion();
    return exposicion
      ? this.documentos.visibles('exposiciones', exposicion.id, exposicion.documentos)
      : [];
  });

  /** Los elegidos con «Subir Documentos», que se suben al guardar. */
  protected readonly documentosPorSubir = computed(() => {
    const exposicion = this.exposicion();
    return exposicion ? this.documentos.porSubir('exposiciones', exposicion.id) : [];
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
    const exposicion = this.exposicion();
    return [exposicion?.correo, exposicion?.fono].filter((dato): dato is string => !!dato);
  });

  constructor() {
    this.estadoSala.seguir(() => this.exposicion());

    effect(() => {
      const id = Number(this.id());
      untracked(() => void this.cargar(id));
    });

    // El selector de asignación necesita las cuentas: se piden solo a quien
    // puede asignar (la API no se las da al expositor).
    effect(() => {
      if (this.puedeAsignarExpositor()) untracked(() => this.servicio.cargarPersonas());
    });
  }

  private async cargar(id: number): Promise<void> {
    this.cargando.set(true);
    try {
      await this.servicio.cargarExposicion(id);
    } catch (error) {
      this.aviso.open(mensajeDeError(error, 'No se pudo cargar la exposición'), 'Cerrar', { duration: 5000 });
    } finally {
      this.cargando.set(false);
    }
  }

  // ─── Edición ──────────────────────────────────────────────────────────

  /**
   * Quién afina esta ficha: los organizadores de su edición, que la crearon, y
   * —si la exposición está asignada a una cuenta— esa persona, que es quien
   * mejor conoce su charla y quien sube sus archivos.
   */
  protected readonly editando = computed(() => {
    const exposicion = this.exposicion();
    if (!exposicion) return false;
    return (
      this.auth.editando() &&
      this.auth.puedeEditarActividad(
        'expositor.modificar',
        exposicion.fkWorkshop,
        exposicion.fkExpositor,
      )
    );
  });

  /** Permiso de la fila «Subir o eliminar archivos de la exposición». */
  protected readonly puedeSubirDocumentos = computed(() => {
    const exposicion = this.exposicion();
    return !!exposicion &&
      this.auth.puedeEditarActividad('expositor.archivos', exposicion.fkWorkshop, exposicion.fkExpositor);
  });

  /**
   * «Subir Documentos» y quitar los subidos aparecen solo con el modo edición,
   * como en la página de un taller, y como todo en él esperan a «Guardar
   * cambios».
   */
  protected readonly editandoDocumentos = computed(
    () => this.auth.editando() && this.puedeSubirDocumentos(),
  );

  /**
   * El selector «Asignada a», como en el listado de la edición: «Asignar un
   * expositor a una exposición» es fila propia de la Tabla RBAC v13, y el
   * expositor asignado, que también edita aquí, no la tiene.
   */
  protected readonly puedeAsignarExpositor = computed(() => {
    const exposicion = this.exposicion();
    return this.editando() && !!exposicion && this.auth.puedeEn('expositor.asignar', exposicion.fkWorkshop);
  });

  /** Solo las cuentas de expositor vinculadas a la edición de la exposición, como exige la API. */
  protected readonly expositores = computed(() =>
    this.servicio.personasConRol('expositor', this.exposicion()?.fkWorkshop),
  );

  /** Queda pendiente, como en el listado: se aplica con «Guardar cambios». */
  protected asignarExpositor(persona: number | null): void {
    const exposicion = this.exposicion();
    if (exposicion) this.servicio.asignar('exposiciones', exposicion.id, persona);
  }

  protected actualizar(
    campo: 'titulo' | 'nomExpositores' | 'organizacion' | 'descripcion' | 'correo' | 'fono',
    valor: string,
  ): void {
    const exposicion = this.exposicion();
    if (!exposicion) return;
    // Un contacto vacío vuelve a «No especificado»: se guarda como nulo.
    const vaciable = campo === 'correo' || campo === 'fono';
    this.servicio.actualizarExposicion(exposicion.id, { [campo]: vaciable ? valor || null : valor });
  }

  protected agregarEtiqueta(): void {
    const exposicion = this.exposicion();
    if (!exposicion || exposicion.etiquetas.length >= this.maximos.etiquetas) return;
    this.servicio.agregarEtiqueta('exposiciones', exposicion.id);
  }

  protected actualizarEtiqueta(indice: number, texto: string): void {
    const exposicion = this.exposicion();
    if (exposicion) this.servicio.actualizarEtiqueta('exposiciones', exposicion.id, indice, texto);
  }

  protected quitarEtiqueta(indice: number): void {
    const exposicion = this.exposicion();
    if (exposicion) this.servicio.quitarEtiqueta('exposiciones', exposicion.id, indice);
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
    const exposicion = this.exposicion();
    if (!archivos.length || !exposicion) return;
    const mensaje = this.documentos.agregar('exposiciones', exposicion.id, archivos, exposicion.documentos);
    if (mensaje) this.aviso.open(mensaje, 'Cerrar', { duration: 6000 });
  }

  /** La «X» de un documento guardado: se borra al guardar, tras confirmarlo. */
  protected quitarDocumento(documento: Archivo): void {
    const exposicion = this.exposicion();
    if (exposicion) this.documentos.quitarGuardado('exposiciones', exposicion.id, documento);
  }

  /** La «X» de uno por subir: sale de la lista, y no se sube. */
  protected quitarPorSubir(id: number): void {
    const exposicion = this.exposicion();
    if (exposicion) this.documentos.quitarPorSubir('exposiciones', exposicion.id, id);
  }

  /** Solo los guardados: lo que está por subir todavía no existe en el servidor. */
  protected descargarTodo(): Promise<void> {
    return this.archivos
      .descargarVarios(this.documentosGuardados(), this.documentosProtegidos())
      .catch(() => this.aviso.open('No se pudieron descargar los documentos', 'Cerrar', { duration: 5000 }))
      .then(() => undefined);
  }
}
