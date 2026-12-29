import { Component, LOCALE_ID, computed, effect, inject, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Borrador } from '../../core/servicios/borrador';
import { Autenticacion } from '../../core/servicios/autenticacion';
import { Inscripciones } from '../../core/servicios/inscripciones';
import { mensajeDeError } from '../../core/servicios/api';
import { ETIQUETAS_OCUPACION, InscripcionWorkshop } from '../../core/modelos';
import { Acordeon } from '../../compartido/acordeon/acordeon';
import { normalizar } from '../../core/utilidades/texto';
import { formatoEnChile } from '../../core/utilidades/fechas';

/** Una inscripción con su fecha ya escrita: «13 nov 2024» y «18:46». */
interface FilaInscripcion {
  inscripcion: InscripcionWorkshop;
  fecha: string;
  hora: string;
}

/** Una edición tal como la enseña la página: sus inscripciones, ya buscadas y ordenadas. */
interface EdicionVisible {
  id: number;
  nombre: string;
  /** Las inscritas en la edición, encuentre o no la búsqueda a todas. */
  total: number;
  filas: FilaInscripcion[];
}

/**
 * Las inscripciones de todas las ediciones (`/admin/inscripciones`), cada
 * edición en un acordeón con su número de inscritos. La búsqueda mira solo el
 * nombre y apellido, y «Exportar» descarga lo que se ve. En modo edición, el
 * administrador las borra con la papelera de cada fila, al guardar.
 */
@Component({
  selector: 'app-admin-inscripciones',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, Acordeon],
  templateUrl: './admin-inscripciones.html',
  styleUrl: './admin-inscripciones.scss',
})
export class AdminInscripciones {
  private readonly servicio = inject(Inscripciones);
  private readonly auth = inject(Autenticacion);
  private readonly aviso = inject(MatSnackBar);
  private readonly locale = inject(LOCALE_ID);

  protected readonly cargando = this.servicio.cargando;
  protected readonly ocupaciones = ETIQUETAS_OCUPACION;
  protected readonly borrador = inject(Borrador);

  protected readonly puedeEliminar = computed(
    () => this.auth.editando() && this.auth.puede('inscripciones.eliminar'),
  );
  protected readonly busqueda = signal('');
  /**
   * Las ediciones plegadas. Al entrar, ninguna: todas desplegadas, como en el
   * repositorio y en `/admin/postulaciones`. Se guardan las plegadas y no las
   * abiertas para que también nazca desplegada una edición que llega después,
   * con la respuesta de la API.
   */
  protected readonly plegadas = signal<ReadonlySet<number>>(new Set());

  /**
   * Las ediciones que se enseñan: solo las que tienen alguna inscripción. Buscando,
   * solo las que tienen a alguien con ese nombre, y de ellas solo esas personas.
   * Dentro de cada una, de la inscripción más nueva a la más antigua.
   */
  protected readonly ediciones = computed<EdicionVisible[]>(() => {
    const texto = normalizar(this.busqueda());
    return this.servicio.ediciones()
      .map((edicion) => ({
        id: edicion.id,
        nombre: edicion.titulo,
        total: edicion.inscripciones.length,
        filas: edicion.inscripciones
          .filter((i) => !texto || normalizar(i.nombreApellido).includes(texto))
          .sort((a, b) => Date.parse(b.fechaInscrito) - Date.parse(a.fechaInscrito))
          .map((inscripcion) => this.fila(inscripcion)),
      }))
      .filter((edicion) => edicion.filas.length > 0);
  });

  /**
   * El total junto al título: todas las inscripciones de todas las ediciones
   * (las que no tienen ninguna suman cero), sin mirar la búsqueda. Así no
   * cambia al buscar, como el número de cada acordeón.
   */
  protected readonly total = computed(() =>
    this.servicio.ediciones().reduce((suma, edicion) => suma + edicion.inscripciones.length, 0),
  );

  /**
   * A su derecha, en cuántas ediciones, como en `/admin/postulaciones`: solo
   * las que tienen alguna inscripción, y también sin mirar la búsqueda.
   */
  protected readonly totalEdiciones = computed(
    () => this.servicio.ediciones().filter((edicion) => edicion.inscripciones.length > 0).length,
  );

  /**
   * Las inscripciones que se ven: buscando, solo las que coinciden. Es lo que
   * descarga «Exportar», que sin ninguna se apaga.
   */
  protected readonly encontradas = computed(() =>
    this.ediciones().reduce((suma, edicion) => suma + edicion.filas.length, 0),
  );

  constructor() {
    // También al cambiar la sesión: sin `inscripciones.ver` la API no las da.
    effect(() => {
      this.auth.rol();
      untracked(() => {
        this.servicio.cargar().catch((error) =>
          this.aviso.open(mensajeDeError(error, 'No se pudieron cargar las inscripciones'), 'Cerrar', {
            duration: 5000,
          }),
        );
      });
    });
  }

  /**
   * Buscando, se despliegan las ediciones donde hay alguien con ese nombre:
   * cerradas, la búsqueda no enseñaría nada. Solo se despliegan, no se pliega
   * ninguna: una búsqueda sin resultados no deshace lo que se abrió a mano, y
   * al borrarla todo queda como estaba.
   */
  protected buscar(evento: Event): void {
    this.busqueda.set((evento.target as HTMLInputElement).value);
    if (normalizar(this.busqueda())) {
      const conResultados = new Set(this.ediciones().map((e) => e.id));
      this.plegadas.update((plegadas) => new Set([...plegadas].filter((id) => !conResultados.has(id))));
    }
  }

  protected alternar(id: number): void {
    this.plegadas.update((plegadas) => {
      const nuevas = new Set(plegadas);
      if (!nuevas.delete(id)) nuevas.add(id);
      return nuevas;
    });
  }

  protected quitar(edicion: string, inscripcion: InscripcionWorkshop): void {
    this.servicio.quitar(edicion, inscripcion);
  }

  protected exportar(): void {
    this.servicio.exportarCsv(
      this.ediciones().flatMap((edicion) =>
        edicion.filas.map(({ inscripcion }) => ({ edicion: edicion.nombre, inscripcion })),
      ),
    );
  }

  /** `MMM` lleva punto en español («nov.»): sin él, como en la tarjeta de taller. */
  private fila(inscripcion: InscripcionWorkshop): FilaInscripcion {
    return {
      inscripcion,
      fecha: formatoEnChile(inscripcion.fechaInscrito, 'd MMM y', this.locale).replace('.', ''),
      hora: formatoEnChile(inscripcion.fechaInscrito, 'HH:mm', this.locale),
    };
  }
}
