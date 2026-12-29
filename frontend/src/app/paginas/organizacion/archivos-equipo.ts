import { Component, LOCALE_ID, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Autenticacion } from '../../core/servicios/autenticacion';
import { ArchivosEquipo } from '../../core/servicios/archivos-equipo';
import { mensajeDeError } from '../../core/servicios/api';
import {
  ArchivoDeEquipo, LIMITES_SUBIDA, MAXIMO_ARCHIVOS_EQUIPO, aceptarDe, avisoDeTipos, claveDeNombre,
  esTipoAdmitido, excesoDePeso, textoDePeso, tipoDeSubida,
} from '../../core/modelos';
import { formatoEnChile } from '../../core/utilidades/fechas';
import {
  DatosConfirmacion, DialogoConfirmacion,
} from '../../compartido/dialogo-confirmacion/dialogo-confirmacion';

/** El icono de cada tipo de archivo, como en el repositorio. */
const ICONOS: Readonly<Record<string, string>> = {
  pdf: 'picture_as_pdf', zip: 'folder_zip', png: 'image', jpg: 'image', jpeg: 'image', ico: 'image',
  xlsx: 'table_chart', xls: 'table_chart', docx: 'article', doc: 'article', txt: 'description',
  pptx: 'slideshow', ppt: 'slideshow', mp4: 'movie',
};

/**
 * Los archivos del espacio de trabajo de un equipo: solo los ven, suben y
 * descargan sus integrantes y quienes organizan la edición. Subir y borrar van
 * al momento, sin modo edición, como la conversación. Cada cual borra lo que
 * subió; quienes moderan, cualquiera.
 */
@Component({
  selector: 'app-archivos-equipo',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './archivos-equipo.html',
  styleUrl: './archivos-equipo.scss',
})
export class ArchivosDelEquipo {
  readonly equipoId = input.required<number>();
  /** Si puede borrar los archivos que subieron otras personas. */
  readonly puedeModerar = input(false);

  private readonly auth = inject(Autenticacion);
  private readonly servicio = inject(ArchivosEquipo);
  private readonly ventanas = inject(MatDialog);
  private readonly locale = inject(LOCALE_ID);

  protected readonly aceptar = aceptarDe('documento');
  protected readonly maximo = MAXIMO_ARCHIVOS_EQUIPO;
  protected readonly textoDePeso = textoDePeso;

  protected readonly archivos = signal<ArchivoDeEquipo[] | null>(null);
  protected readonly error = signal('');
  protected readonly avisos = signal<string[]>([]);
  /** Nombre del archivo que se está subiendo, o `null`. */
  protected readonly subiendo = signal<string | null>(null);
  protected readonly enCamino = signal<ReadonlySet<number>>(new Set());

  protected readonly lleno = computed(() => (this.archivos()?.length ?? 0) >= MAXIMO_ARCHIVOS_EQUIPO);

  constructor() {
    effect(() => {
      const equipoId = this.equipoId();
      untracked(() => void this.cargar(equipoId));
    });
  }

  private async cargar(equipoId: number): Promise<void> {
    this.archivos.set(null);
    this.error.set('');
    this.avisos.set([]);
    try {
      const lista = await this.servicio.listar(equipoId);
      if (equipoId === this.equipoId()) this.archivos.set(lista);
    } catch (error) {
      if (equipoId === this.equipoId()) this.error.set(mensajeDeError(error, 'No se pudieron cargar los archivos.'));
    }
  }

  // ─── Lectura ──────────────────────────────────────────────────────────

  protected iconoDe(extension: string): string {
    return ICONOS[extension] ?? 'draft';
  }

  protected fecha(archivo: ArchivoDeEquipo): string {
    return formatoEnChile(archivo.fechaCreado, 'd MMM yyyy, HH:mm', this.locale);
  }

  protected puedeBorrar(archivo: ArchivoDeEquipo): boolean {
    return this.puedeModerar() || (!!archivo.subidoPor && archivo.subidoPor.id === this.auth.usuario()?.id);
  }

  // ─── Subir, descargar y borrar (al momento) ───────────────────────────

  /**
   * Sube uno tras otro los archivos elegidos. Antes descarta, con su aviso, los
   * que la API rechazaría: de un tipo no admitido, más pesados que el límite de
   * su tipo, con el nombre de otro del equipo o que ya no caben.
   */
  protected async elegir(campo: HTMLInputElement): Promise<void> {
    const elegidos = [...(campo.files ?? [])];
    campo.value = '';
    if (!elegidos.length || this.subiendo() !== null) return;

    const equipoId = this.equipoId();
    const ocupados = new Set((this.archivos() ?? []).map((a) => claveDeNombre(`${a.nombre}.${a.extension}`)));
    let libres = MAXIMO_ARCHIVOS_EQUIPO - (this.archivos()?.length ?? 0);
    const noAdmitidos: string[] = [];
    const avisos: string[] = [];
    const validos: File[] = [];
    for (const archivo of elegidos) {
      if (!esTipoAdmitido(archivo.name, 'documento')) {
        noAdmitidos.push(archivo.name);
        continue;
      }
      const exceso = excesoDePeso(archivo.name, archivo.size, LIMITES_SUBIDA[tipoDeSubida(archivo.name)]);
      if (exceso) {
        avisos.push(`${exceso}: no se subió`);
        continue;
      }
      const clave = claveDeNombre(archivo.name);
      if (ocupados.has(clave)) {
        avisos.push(`Ya hay un archivo llamado «${archivo.name}» en este equipo: no se subió`);
        continue;
      }
      if (libres <= 0) {
        avisos.push(`«${archivo.name}» no se subió: el equipo ya tiene ${MAXIMO_ARCHIVOS_EQUIPO} archivos, el máximo`);
        continue;
      }
      libres--;
      ocupados.add(clave);
      validos.push(archivo);
    }
    if (noAdmitidos.length) avisos.unshift(avisoDeTipos(noAdmitidos, 'documento'));
    this.avisos.set(avisos);
    this.error.set('');

    for (const archivo of validos) {
      this.subiendo.set(archivo.name);
      try {
        const nuevo = await this.servicio.subir(equipoId, archivo);
        if (equipoId === this.equipoId()) this.archivos.update((lista) => [nuevo, ...(lista ?? [])]);
      } catch (error) {
        this.avisos.update((lista) => [
          ...lista, mensajeDeError(error, `No se pudo subir «${archivo.name}».`),
        ]);
      }
    }
    this.subiendo.set(null);
  }

  protected async descargar(archivo: ArchivoDeEquipo): Promise<void> {
    if (this.enCamino().has(archivo.id)) return;
    this.marcar(archivo.id, true);
    try {
      await this.servicio.descargar(archivo);
    } catch (error) {
      this.error.set(mensajeDeError(error, `No se pudo descargar «${archivo.nombre}.${archivo.extension}».`));
    } finally {
      this.marcar(archivo.id, false);
    }
  }

  protected async borrar(archivo: ArchivoDeEquipo): Promise<void> {
    if (this.enCamino().has(archivo.id)) return;
    const propio = archivo.subidoPor?.id === this.auth.usuario()?.id;
    const confirmado = await firstValueFrom(this.ventanas.open<DialogoConfirmacion, DatosConfirmacion, boolean>(
      DialogoConfirmacion,
      {
        data: {
          titulo: `¿Borrar «${archivo.nombre}.${archivo.extension}»?`,
          mensaje: propio
            ? 'Desaparece para todo el equipo. No se puede deshacer.'
            : `Lo subió ${archivo.subidoPor?.nombreApellido ?? 'una cuenta eliminada'}: desaparece para todo el equipo. No se puede deshacer.`,
          confirmar: 'Borrar',
        },
        width: 'min(480px, 94vw)',
      },
    ).afterClosed());
    if (!confirmado) return;

    this.marcar(archivo.id, true);
    try {
      await this.servicio.eliminar(archivo.id);
      this.archivos.update((lista) => (lista ?? []).filter((a) => a.id !== archivo.id));
    } catch (error) {
      this.error.set(mensajeDeError(error, 'No se pudo borrar el archivo.'));
    } finally {
      this.marcar(archivo.id, false);
    }
  }

  private marcar(id: number, activo: boolean): void {
    this.enCamino.update((ids) => {
      const nuevos = new Set(ids);
      if (activo) nuevos.add(id);
      else nuevos.delete(id);
      return nuevos;
    });
  }
}
