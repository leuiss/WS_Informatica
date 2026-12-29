import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatDialog } from '@angular/material/dialog';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Autenticacion } from '../../core/servicios/autenticacion';
import { Postulaciones } from '../../core/servicios/postulaciones';
import { Borrador } from '../../core/servicios/borrador';
import { mensajeDeError } from '../../core/servicios/api';
import {
  ESTADOS, EstadoPostulacion, ModalidadPostulacion, Postulacion, etiquetaEstado, etiquetaModalidad,
} from '../../core/modelos';
import { DecisionPostulacion, DetallePostulacion } from './detalle-postulacion';
import { Acordeon } from '../../compartido/acordeon/acordeon';
import { normalizar } from '../../core/utilidades/texto';

/** Las postulaciones de una edición, en su acordeón. */
interface GrupoEdicion {
  id: number;
  nombre: string;
  postulaciones: Postulacion[];
}

/** Los botones de arriba, como en el repositorio: todas, o solo las de una modalidad. */
type FiltroModalidad = 'todos' | ModalidadPostulacion;

const FILTROS: { valor: FiltroModalidad; etiqueta: string }[] = [
  { valor: 'todos', etiqueta: 'Todos' },
  { valor: 'exposicion', etiqueta: 'Exposición' },
  { valor: 'taller', etiqueta: 'Taller' },
];

@Component({
  selector: 'app-admin-postulaciones',
  imports: [MatButtonModule, MatIconModule, MatSelectModule, MatTooltipModule, Acordeon],
  templateUrl: './admin-postulaciones.html',
  styleUrl: './admin-postulaciones.scss',
})
export class AdminPostulaciones {
  private readonly postulaciones = inject(Postulaciones);
  private readonly ventanas = inject(MatDialog);
  private readonly aviso = inject(MatSnackBar);
  protected readonly auth = inject(Autenticacion);

  protected readonly estados = ESTADOS;
  protected readonly etiquetaEstado = etiquetaEstado;
  protected readonly etiquetaModalidad = etiquetaModalidad;
  protected readonly cargando = this.postulaciones.cargando;
  protected readonly borrador = inject(Borrador);

  protected readonly puedeEliminar = computed(
    () => this.auth.editando() && this.auth.puede('postulaciones.eliminar'),
  );

  protected readonly filtros = FILTROS;
  protected readonly filtroModalidad = signal<FiltroModalidad>('todos');
  protected readonly filtroEstado = signal<EstadoPostulacion | null>(null);
  protected readonly busqueda = signal('');
  /**
   * Las ediciones plegadas. Al entrar, ninguna: todas desplegadas, como en el
   * repositorio. Se guardan las plegadas y no las abiertas para que también
   * nazca desplegada una edición que llega después, con la respuesta de la API.
   */
  protected readonly plegadas = signal<ReadonlySet<number>>(new Set());

  /** El resumen junto a los filtros cuenta todas, como el del repositorio. */
  protected readonly total = computed(() => this.postulaciones.lista().length);
  protected readonly totalEdiciones = computed(
    () => new Set(this.postulaciones.lista().map((p) => p.fkWorkshop)).size,
  );

  /**
   * Los filtros y la búsqueda se aplican aquí y no en la API: son pocas filas.
   * El backend devuelve las de todas las ediciones; decidir sobre cada una lo
   * limita la ventana de la postulación. Por edición no se filtra: cada una
   * tiene su acordeón. La búsqueda mira el nombre y apellido, la organización
   * y el título de la propuesta, sin tildes.
   */
  protected readonly visibles = computed(() => {
    const modalidad = this.filtroModalidad();
    const estado = this.filtroEstado();
    const texto = normalizar(this.busqueda());
    return this.postulaciones.lista().filter(
      (p) =>
        (modalidad === 'todos' || p.modalidad === modalidad) &&
        (!estado || p.estado === estado) &&
        (!texto ||
          normalizar(p.nombreApellido).includes(texto) ||
          normalizar(p.organizacion).includes(texto) ||
          normalizar(p.titulo).includes(texto)),
    );
  });

  /**
   * Las visibles, agrupadas por su edición, de la última a la primera
   * (`ordenVisual`), como el repositorio. Dentro de cada una, en
   * el orden de la API: la más nueva primero. La píldora de cada edición
   * cuenta las que se ven, como en el repositorio.
   */
  protected readonly grupos = computed<GrupoEdicion[]>(() => {
    const porEdicion = new Map<number, GrupoEdicion & { orden: number }>();
    for (const postulacion of this.visibles()) {
      let grupo = porEdicion.get(postulacion.fkWorkshop);
      if (!grupo) {
        grupo = {
          id: postulacion.fkWorkshop,
          nombre: postulacion.workshop?.titulo ?? `Edición ${postulacion.fkWorkshop}`,
          orden: postulacion.workshop?.ordenVisual ?? -1,
          postulaciones: [],
        };
        porEdicion.set(postulacion.fkWorkshop, grupo);
      }
      grupo.postulaciones.push(postulacion);
    }
    return [...porEdicion.values()].sort((a, b) => b.orden - a.orden);
  });

  constructor() {
    // También al cambiar la sesión: sin `postulaciones.ver` la API no las da.
    effect(() => {
      this.auth.rol();
      untracked(() => {
        this.postulaciones.cargar().catch((error) =>
          this.avisar(error, 'No se pudieron cargar las postulaciones'),
        );
      });
    });
  }

  protected cambiarEstado(valor: EstadoPostulacion | null): void {
    this.filtroEstado.set(valor);
    this.abrirConResultados();
  }

  protected filtrar(filtro: FiltroModalidad): void {
    this.filtroModalidad.set(filtro);
    this.abrirConResultados();
  }

  protected buscar(evento: Event): void {
    this.busqueda.set((evento.target as HTMLInputElement).value);
    this.abrirConResultados();
  }

  /**
   * Buscando o filtrando, se despliegan las ediciones donde hay algo: cerradas,
   * no se vería el resultado. Solo se despliegan, no se pliega ninguna, como
   * en el repositorio.
   */
  private abrirConResultados(): void {
    const sinFiltros =
      this.filtroModalidad() === 'todos' && !this.filtroEstado() && !normalizar(this.busqueda());
    if (sinFiltros) return;
    const conResultados = new Set(this.grupos().map((g) => g.id));
    this.plegadas.update((plegadas) => new Set([...plegadas].filter((id) => !conResultados.has(id))));
  }

  protected alternar(id: number): void {
    this.plegadas.update((plegadas) => {
      const nuevas = new Set(plegadas);
      if (!nuevas.delete(id)) nuevas.add(id);
      return nuevas;
    });
  }

  /** Abre la postulación y, si se decide algo en la ventana, lo guarda. */
  protected abrir(postulacion: Postulacion): void {
    this.ventanas
      .open<DetallePostulacion, Postulacion, DecisionPostulacion>(DetallePostulacion, {
        data: postulacion,
        // Sin `maxWidth`, Material limita la ventana a 560 px
        width: 'min(840px, 94vw)',
        maxWidth: '94vw',
        autoFocus: false,
      })
      .afterClosed()
      .subscribe((decision) => {
        if (decision) void this.decidir(postulacion, decision);
      });
  }

  protected quitar(postulacion: Postulacion): void {
    this.postulaciones.quitar(postulacion);
  }

  private async decidir(postulacion: Postulacion, estado: DecisionPostulacion): Promise<void> {
    try {
      await this.postulaciones.decidir(postulacion.id, estado);
      this.aviso.open(
        `Postulación de ${postulacion.nombreApellido} ${etiquetaEstado(estado).toLowerCase()}`,
        'Cerrar',
        { duration: 3000 },
      );
    } catch (error) {
      this.avisar(error, 'No se pudo guardar la decisión');
    }
  }

  private avisar(error: unknown, porDefecto: string): void {
    this.aviso.open(mensajeDeError(error, porDefecto), 'Cerrar', { duration: 5000 });
  }
}
