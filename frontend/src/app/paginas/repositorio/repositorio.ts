import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Autenticacion } from '../../core/servicios/autenticacion';
import { Repositorio } from '../../core/servicios/repositorio';
import { ArchivosProtegidos } from '../../core/servicios/archivos-protegidos';
import { mensajeDeError } from '../../core/servicios/api';
import { ArchivoRepositorio, textoDePeso } from '../../core/modelos';
import { Acordeon } from '../../compartido/acordeon/acordeon';
import { Encabezado2 } from '../../compartido/encabezado-2/encabezado-2';
import { DescargaArchivo } from '../../compartido/archivo-protegido/archivo-protegido';
import { normalizar } from '../../core/utilidades/texto';

/** Los archivos de una edición, en su acordeón. */
interface GrupoEdicion {
  /** `null` para los que no tienen edición, que van al final. */
  id: number | null;
  nombre: string;
  archivos: ArchivoRepositorio[];
}

/** Los botones de arriba: todos, o solo los de exposiciones o los de talleres. */
type FiltroTipo = 'todos' | 'exposicion' | 'taller';

const FILTROS: { valor: FiltroTipo; etiqueta: string }[] = [
  { valor: 'todos', etiqueta: 'Todos' },
  { valor: 'exposicion', etiqueta: 'Exposición' },
  { valor: 'taller', etiqueta: 'Taller' },
];

@Component({
  selector: 'app-repositorio',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule, Acordeon, Encabezado2, DescargaArchivo],
  templateUrl: './repositorio.html',
  styleUrl: './repositorio.scss',
})
export class RepositorioPagina {
  protected readonly auth = inject(Autenticacion);
  protected readonly repositorio = inject(Repositorio);
  private readonly archivos = inject(ArchivosProtegidos);
  private readonly aviso = inject(MatSnackBar);

  protected readonly textoDePeso = textoDePeso;

  /**
   * Las ediciones plegadas (`null`, la de los archivos sin edición). Al
   * entrar, ninguna: todas desplegadas. Se guardan las plegadas y no las
   * abiertas para que también nazca desplegada una edición que llega después,
   * con la respuesta de la API o al cambiar la sesión.
   */
  protected readonly plegadas = signal<ReadonlySet<number | null>>(new Set());

  protected readonly documentos = this.repositorio.archivos;

  protected readonly filtros = FILTROS;
  protected readonly filtro = signal<FiltroTipo>('todos');
  protected readonly busqueda = signal('');

  /** El resumen bajo el título cuenta todo el repositorio, sin filtros. */
  protected readonly pesoTotal = computed(() =>
    textoDePeso(this.documentos().reduce((s, d) => s + d.pesoBytes, 0)),
  );

  protected readonly totalEdiciones = computed(
    () => new Set(this.documentos().map((d) => d.origen.edicion?.id ?? null)).size,
  );

  /**
   * Lo que dejan pasar el filtro y la búsqueda. «Todos» incluye los archivos
   * sueltos de una edición, que no son de ninguna actividad. La búsqueda mira
   * el título de la charla o el taller y el nombre del archivo, sin tildes.
   */
  protected readonly filtrados = computed(() => {
    const tipo = this.filtro();
    const texto = normalizar(this.busqueda());
    return this.documentos().filter(
      (d) =>
        (tipo === 'todos' || d.origen.tipo === tipo) &&
        (!texto ||
          normalizar(d.origen.titulo ?? '').includes(texto) ||
          normalizar(`${d.nombre}.${d.extension}`).includes(texto)),
    );
  });

  /**
   * Los archivos que se ven agrupados por su edición, de la última a la
   * primera (`ordenVisual`). Dentro de cada una, en el orden de la API.
   */
  protected readonly grupos = computed<GrupoEdicion[]>(() => {
    const porEdicion = new Map<number | null, GrupoEdicion & { orden: number }>();
    for (const documento of this.filtrados()) {
      const edicion = documento.origen.edicion;
      const clave = edicion?.id ?? null;
      let grupo = porEdicion.get(clave);
      if (!grupo) {
        grupo = {
          id: clave,
          nombre: edicion?.titulo ?? 'Sin edición',
          orden: edicion?.ordenVisual ?? -1,
          archivos: [],
        };
        porEdicion.set(clave, grupo);
      }
      grupo.archivos.push(documento);
    }
    return [...porEdicion.values()].sort((a, b) => b.orden - a.orden);
  });

  constructor() {
    // También al cambiar la sesión: quien puede ve además los documentos de
    // ediciones privadas.
    effect(() => {
      this.auth.rol();
      untracked(() => {
        this.repositorio.cargar().catch((error) =>
          this.aviso.open(mensajeDeError(error, 'No se pudo cargar el repositorio'), 'Cerrar', { duration: 5000 }),
        );
      });
    });
  }

  protected filtrar(filtro: FiltroTipo): void {
    this.filtro.set(filtro);
    this.abrirConResultados();
  }

  protected buscar(evento: Event): void {
    this.busqueda.set((evento.target as HTMLInputElement).value);
    this.abrirConResultados();
  }

  /**
   * Buscando o filtrando, se despliegan las ediciones donde hay algo: cerradas,
   * no se vería el resultado. Solo se despliegan, no se pliega ninguna, como
   * en `/admin/inscripciones`.
   */
  private abrirConResultados(): void {
    if (this.filtro() === 'todos' && !normalizar(this.busqueda())) return;
    const conResultados = new Set(this.grupos().map((g) => g.id));
    this.plegadas.update((plegadas) => new Set([...plegadas].filter((id) => !conResultados.has(id))));
  }

  /** Lo que se lee primero: el título de su charla o taller; si no tiene, el nombre del archivo. */
  protected tituloDe(documento: ArchivoRepositorio): string {
    return documento.origen.titulo ?? documento.nombre;
  }

  protected protegido(documento: ArchivoRepositorio): boolean {
    return !this.archivos.esPublico(documento.origen.edicion?.id);
  }

  protected alternar(id: number | null): void {
    this.plegadas.update((plegadas) => {
      const nuevas = new Set(plegadas);
      if (!nuevas.delete(id)) nuevas.add(id);
      return nuevas;
    });
  }

  /**
   * Quién ve la papelera de cada documento, en modo edición.
   *
   * Un adjunto se borra con el permiso de su actividad —la persona asignada,
   * el organizador de esa edición o el administrador—, que es exactamente lo
   * que comprueba el backend. Los documentos sueltos de una edición, que ya no
   * se pueden crear, siguen la regla del repositorio.
   */
  protected puedeEliminar(documento: ArchivoRepositorio): boolean {
    if (!this.auth.editando()) return false;
    const { edicion, tipo, asignadoId } = documento.origen;

    if (tipo === 'taller') {
      return this.auth.puedeEditarActividad('tallerista.archivos', edicion?.id, asignadoId);
    }
    if (tipo === 'exposicion') {
      return this.auth.puedeEditarActividad('expositor.archivos', edicion?.id, asignadoId);
    }
    return this.auth.puedeEn('repositorio.modificar', edicion?.id ?? null);
  }

  /** Lo quita de la lista: se borra al pulsar «Guardar cambios». */
  protected quitar(documento: ArchivoRepositorio): void {
    this.repositorio.quitar(documento);
  }

  protected iconoDe(extension: string): string {
    const mapa: Record<string, string> = {
      pdf: 'picture_as_pdf', zip: 'folder_zip', png: 'image', jpg: 'image', jpeg: 'image',
      xlsx: 'table_chart', xls: 'table_chart', docx: 'article', doc: 'article',
      pptx: 'slideshow', ppt: 'slideshow', mp4: 'movie',
    };
    return mapa[extension] ?? 'draft';
  }
}
