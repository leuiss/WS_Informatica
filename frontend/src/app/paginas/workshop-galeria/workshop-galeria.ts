import { Component, computed, effect, inject, input, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CdkDragDrop, moveItemInArray } from '@angular/cdk/drag-drop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatDialog } from '@angular/material/dialog';
import { Autenticacion } from '../../core/servicios/autenticacion';
import { Borrador } from '../../core/servicios/borrador';
import { Galeria } from '../../core/servicios/galeria';
import { Workshops } from '../../core/servicios/workshops';
import { ArchivosProtegidos } from '../../core/servicios/archivos-protegidos';
import { mensajeDeError } from '../../core/servicios/api';
import { Encabezado2 } from '../../compartido/encabezado-2/encabezado-2';
import { BLOQUES_GALERIA, BloqueGaleria } from '../../core/modelos';
import { DatosVisor, VisorFotos } from './visor-fotos';
import { Casilla, SeccionGaleria } from './seccion-galeria';

/**
 * Galería de una edición: solo sus fotos, sin textos ni fichas, en dos bloques
 * que siempre se ven, en este orden: el evento principal y, debajo, los
 * talleres. Un bloque sin fotos dice «Sin fotos».
 *
 * Las fotos son filas de `archivos` marcadas con `enGaleria` y con su bloque,
 * de modo que comparten subida, borrado y servidor de ficheros con el
 * repositorio sin aparecer en él. Subirlas, borrarlas, ordenarlas y pasarlas al
 * otro bloque espera a «Guardar cambios» (`Galeria`).
 */
@Component({
  selector: 'app-workshop-galeria',
  imports: [RouterLink, MatButtonModule, MatIconModule, Encabezado2, SeccionGaleria],
  templateUrl: './workshop-galeria.html',
  styleUrl: './workshop-galeria.scss',
})
export class WorkshopGaleria {
  readonly slug = input<string>('');

  private readonly workshops = inject(Workshops);
  private readonly galeria = inject(Galeria);
  private readonly auth = inject(Autenticacion);
  private readonly aviso = inject(MatSnackBar);
  private readonly archivos = inject(ArchivosProtegidos);
  private readonly ventanas = inject(MatDialog);
  protected readonly borrador = inject(Borrador);

  protected readonly edicionesListas = this.workshops.edicionesListas;
  protected readonly cargando = this.galeria.cargando;

  /** Una edición privada no aparece para quien no puede verla: su galería, tampoco. */
  protected readonly edicion = computed(() => this.workshops.obtenerPorSlug(this.slug()));

  /**
   * Solo el identificador, no la edición entera: así el efecto de más abajo no
   * se reinicia cada vez que cambia cualquier otra cosa de la edición.
   */
  private readonly edicionId = computed(() => this.edicion()?.id ?? null);

  protected readonly protegida = computed(() => !this.archivos.esPublico(this.edicionId()));

  /**
   * Los dos bloques, siempre en este orden. Las casillas de cada uno son las
   * fotos como quedarán al guardar, más las marcadas para borrar (que se ven
   * teñidas de rojo hasta entonces): primero las elegidas y sin subir, que al
   * guardar van al principio, y después las guardadas.
   */
  protected readonly bloques = computed(() => {
    const id = this.edicionId();
    return BLOQUES_GALERIA.map((bloque) => ({
      bloque,
      casillas: id === null ? [] : this.casillasDe(id, bloque),
      total: id === null ? 0 : this.galeria.total(id, bloque),
    }));
  });

  /**
   * Fila «Subir o eliminar fotos de la galería» de la Tabla RBAC v13: «sólo de
   * su workshop vinculado» para el organizador, todo para el administrador. Ver
   * es público, así que no se comprueba.
   */
  private readonly puedeGestionar = computed(() =>
    this.auth.puedeEn('galeria.modificar', this.edicionId()),
  );

  /** Subir, borrar, ordenar y mover aparecen solo con el modo edición, y todo espera a «Guardar cambios». */
  protected readonly editando = computed(() => this.auth.editando() && this.puedeGestionar());

  constructor() {
    effect(() => {
      const id = this.edicionId();
      if (id === null) return;
      untracked(() =>
        this.galeria.cargar(id).catch((error) => this.avisar(error, 'No se pudo cargar la galería')),
      );
    });
  }

  private casillasDe(id: number, bloque: BloqueGaleria): Casilla[] {
    const marcadas = this.galeria.marcadas(id, bloque);
    return [
      ...this.galeria.porSubir(id, bloque).map((nueva) => ({
        clave: `nueva-${nueva.id}`, guardada: null, nueva, marcada: false, movida: false,
      })),
      ...this.galeria.fotos(bloque).map((foto) => ({
        clave: `foto-${foto.id}`, guardada: foto, nueva: null,
        marcada: marcadas.has(foto.id), movida: this.galeria.estaMovida(id, foto),
      })),
    ];
  }

  /** Las fotos elegidas quedan en su bloque, por subir; no se sube nada aún. */
  protected subir(bloque: BloqueGaleria, fotos: File[]): void {
    const id = this.edicionId();
    if (id === null) return;
    const mensaje = this.galeria.agregar(id, bloque, fotos);
    if (mensaje) this.aviso.open(mensaje, 'Cerrar', { duration: 6000 });
  }

  /**
   * La papelera: una foto guardada se marca para borrar al guardar (o se
   * desmarca); una por subir sale de la rejilla, porque aún no existe.
   */
  protected alternar(bloque: BloqueGaleria, casilla: Casilla): void {
    const id = this.edicionId();
    if (id === null) return;
    if (casilla.nueva) this.galeria.quitarPorSubir(id, bloque, casilla.nueva.id);
    else if (casilla.guardada) this.galeria.alternarEliminacion(id, casilla.guardada);
  }

  /** Pasa una foto guardada al otro bloque (o la devuelve), al guardar. */
  protected mover(casilla: Casilla): void {
    const id = this.edicionId();
    if (id === null || !casilla.guardada) return;
    const mensaje = this.galeria.mover(id, casilla.guardada);
    if (mensaje) this.aviso.open(mensaje, 'Cerrar', { duration: 6000 });
  }

  /** El visor recorre solo las fotos del bloque en el que se hizo clic. */
  protected abrir(casillas: Casilla[], casilla: Casilla): void {
    this.ventanas.open<VisorFotos, DatosVisor>(VisorFotos, {
      data: {
        fotos: casillas.map(({ clave, guardada, nueva }) => ({
          clave, id: guardada?.id ?? null, url: nueva?.url ?? null,
        })),
        inicio: Math.max(0, casillas.findIndex(({ clave }) => clave === casilla.clave)),
        protegida: this.protegida(),
        alt: `Foto de ${this.edicion()?.titulo ?? 'la galería'}`,
      },
      width: '100vw',
      maxWidth: '100vw',
      height: '100%',
      maxHeight: '100%',
      panelClass: 'visor-fotos',
      backdropClass: 'visor-fotos-fondo',
      ariaLabel: 'Fotos de la galería',
    });
  }

  /**
   * La manija, como en «Todas las ediciones»: se reordenan las guardadas de un
   * bloque. Las elegidas y sin subir no se mueven: aún no existen, y al guardar
   * van al principio. Por eso la posición se cuenta desde la primera guardada.
   */
  protected reordenar(bloque: BloqueGaleria, arrastre: CdkDragDrop<Casilla[]>): void {
    const id = this.edicionId();
    if (id === null || arrastre.previousIndex === arrastre.currentIndex) return;
    const nuevas = this.galeria.porSubir(id, bloque).length;
    const ids = this.galeria.fotos(bloque).map((foto) => foto.id);
    moveItemInArray(ids, arrastre.previousIndex - nuevas, Math.max(0, arrastre.currentIndex - nuevas));
    this.galeria.reordenar(id, bloque, ids);
  }

  private avisar(error: unknown, porDefecto: string): void {
    this.aviso.open(mensajeDeError(error, porDefecto), 'Cerrar', { duration: 5000 });
  }
}
