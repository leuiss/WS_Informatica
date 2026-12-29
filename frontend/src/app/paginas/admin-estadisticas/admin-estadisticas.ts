import { Component, LOCALE_ID, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { EdicionEstadistica, Estadisticas } from '../../core/servicios/estadisticas';
import {
  ETIQUETAS_OCUPACION, GENEROS_INSCRIPCION, MODALIDADES, OCUPACIONES_INSCRIPCION, ROLES,
} from '../../core/modelos';
import { formatoEnChile } from '../../core/utilidades/fechas';
import { FiltroEstadistica, type OpcionFiltro } from './filtro-estadistica';
import { BarrasEstadistica, FilaBarra, Unidad, enCifras } from './barras-estadistica';

const TODOS = '';

interface Recuento {
  fkWorkshop: number | null;
  cantidad: number;
}

interface Indicador {
  seccion: string;
  etiqueta: string;
  valor: number;
  detalle: string;
  icono: string;
  propio: boolean;
}

function conTodos(etiqueta: string, opciones: OpcionFiltro[]): OpcionFiltro[] {
  return [{ valor: TODOS, etiqueta }, ...opciones];
}

function sumar(filas: { cantidad: number }[]): number {
  return filas.reduce((suma, fila) => suma + fila.cantidad, 0);
}

function coincide(filtro: string, valor: string): boolean {
  return filtro === TODOS || filtro === valor;
}

export const UNIDADES = {
  inscripciones: { una: 'inscripción', varias: 'inscripciones' },
  postulaciones: { una: 'postulación', varias: 'postulaciones' },
  exposiciones: { una: 'exposición', varias: 'exposiciones' },
  talleres: { una: 'taller', varias: 'talleres' },
  usuarios: { una: 'cuenta', varias: 'cuentas' },
  archivos: { una: 'archivo', varias: 'archivos' },
  fotos: { una: 'foto', varias: 'fotos' },
  preguntas: { una: 'pregunta', varias: 'preguntas' },
  respondidas: { una: 'respondida', varias: 'respondidas' },
  estrellas: { una: 'estrella', varias: 'estrellas' },
} satisfies Record<string, Unidad>;

/** Lo que cuenta el bloque de la sala en vivo, a elegir con su filtro. */
type MedidaVivo = 'preguntas' | 'respondidas' | 'estrellas';

@Component({
  selector: 'app-admin-estadisticas',
  imports: [MatButtonModule, MatIconModule, MatSelectModule, FiltroEstadistica, BarrasEstadistica],
  templateUrl: './admin-estadisticas.html',
  styleUrl: './admin-estadisticas.scss',
})
export class AdminEstadisticas {
  protected readonly datos = inject(Estadisticas);
  private readonly locale = inject(LOCALE_ID);

  protected readonly unidades = UNIDADES;
  protected readonly enCifras = enCifras;

  protected readonly opcionesGenero = conTodos('Todos', GENEROS_INSCRIPCION.map((g) => ({ valor: g, etiqueta: g })));
  protected readonly opcionesOcupacion = conTodos(
    'Todas', OCUPACIONES_INSCRIPCION.map((o) => ({ valor: o, etiqueta: ETIQUETAS_OCUPACION[o] })),
  );
  protected readonly opcionesModalidad = conTodos('Todas', MODALIDADES.map((m) => ({ valor: m.valor, etiqueta: m.etiqueta })));
  protected readonly opcionesRol = conTodos('Todos', ROLES.map((r) => ({ valor: r.valor, etiqueta: r.etiqueta })));
  protected readonly opcionesEstado = conTodos('Todas', [
    { valor: 'activa', etiqueta: 'Activas' }, { valor: 'inactiva', etiqueta: 'Inactivas' },
  ]);
  protected readonly opcionesVisibilidad = conTodos('Todas', [
    { valor: 'publica', etiqueta: 'Públicas' }, { valor: 'privada', etiqueta: 'Privadas' },
  ]);
  protected readonly opcionesActividad = conTodos('Todas', [
    { valor: 'taller', etiqueta: 'Talleres' }, { valor: 'exposicion', etiqueta: 'Exposiciones' },
  ]);

  protected readonly generoInscripcion = signal(TODOS);
  protected readonly ocupacionInscripcion = signal(TODOS);
  protected readonly modalidad = signal(TODOS);
  protected readonly generoTaller = signal(TODOS);
  protected readonly ocupacionTaller = signal(TODOS);
  protected readonly edicionTaller = signal(TODOS);
  protected readonly rol = signal(TODOS);
  protected readonly estadoCuenta = signal(TODOS);
  protected readonly edicionUsuario = signal(TODOS);
  protected readonly visibilidad = signal(TODOS);
  protected readonly actividad = signal(TODOS);
  protected readonly edicionVivo = signal(TODOS);
  protected readonly medidaVivo = signal<string>('preguntas');

  /** Sin «Todas»: el bloque cuenta una cosa a la vez. */
  protected readonly opcionesMedidaVivo: OpcionFiltro[] = [
    { valor: 'preguntas', etiqueta: 'Preguntas' },
    { valor: 'respondidas', etiqueta: 'Respondidas' },
    { valor: 'estrellas', etiqueta: 'Estrellas' },
  ];

  constructor() {
    void this.datos.cargar();
  }

  protected readonly ediciones = computed(() => this.datos.panel()?.ediciones ?? []);

  protected readonly actualizado = computed(() => {
    const fecha = this.datos.actualizado();
    return fecha ? formatoEnChile(fecha, 'HH:mm', this.locale) : '';
  });

  private porEdicion(filas: Recuento[]): FilaBarra[] {
    const cuentas = new Map<number, number>();
    for (const fila of filas) {
      if (fila.fkWorkshop !== null) cuentas.set(fila.fkWorkshop, (cuentas.get(fila.fkWorkshop) ?? 0) + fila.cantidad);
    }
    return this.ediciones().map((edicion) => ({
      clave: edicion.id,
      etiqueta: edicion.titulo,
      detalle: edicion.estado ? undefined : 'Privada',
      valor: cuentas.get(edicion.id) ?? 0,
    }));
  }

  protected readonly inscripciones = computed(() =>
    (this.datos.panel()?.inscripciones ?? []).filter(
      (f) => coincide(this.generoInscripcion(), f.genero) && coincide(this.ocupacionInscripcion(), f.ocupacion),
    ),
  );
  protected readonly totalInscripciones = computed(() => sumar(this.inscripciones()));
  protected readonly inscripcionesPorEdicion = computed(() => this.porEdicion(this.inscripciones()));

  protected readonly postulaciones = computed(() =>
    (this.datos.panel()?.postulaciones ?? []).filter((f) => coincide(this.modalidad(), f.modalidad)),
  );
  protected readonly totalPostulaciones = computed(() => sumar(this.postulaciones()));
  protected readonly postulacionesPorEdicion = computed(() => this.porEdicion(this.postulaciones()));

  protected readonly totalExposiciones = computed(() => sumar(this.datos.panel()?.exposiciones ?? []));
  protected readonly exposicionesPorEdicion = computed(() => this.porEdicion(this.datos.panel()?.exposiciones ?? []));

  private readonly talleres = computed(() => this.datos.panel()?.talleres ?? []);
  protected readonly totalTalleres = computed(() => this.talleres().length);
  protected readonly talleresPorEdicion = computed(() =>
    this.porEdicion(this.talleres().map((t) => ({ fkWorkshop: t.fkWorkshop, cantidad: 1 }))),
  );

  private readonly talleresDeLaEdicion = computed(() =>
    this.talleres().filter((t) => coincide(this.edicionTaller(), String(t.fkWorkshop))),
  );
  private readonly inscripcionesDeTalleres = computed(() =>
    (this.datos.panel()?.inscripcionesTaller ?? []).filter(
      (f) => coincide(this.generoTaller(), f.genero) && coincide(this.ocupacionTaller(), f.ocupacion),
    ),
  );
  protected readonly totalInscripcionesTaller = computed(() => {
    const talleres = new Set(this.talleresDeLaEdicion().map((t) => t.id));
    return sumar(this.inscripcionesDeTalleres().filter((f) => talleres.has(f.fkTaller)));
  });
  protected readonly inscripcionesPorTaller = computed<FilaBarra[]>(() => {
    const cuentas = new Map<number, number>();
    for (const fila of this.inscripcionesDeTalleres()) {
      cuentas.set(fila.fkTaller, (cuentas.get(fila.fkTaller) ?? 0) + fila.cantidad);
    }
    const titulos = new Map(this.ediciones().map((e) => [e.id, e.titulo]));
    const todas = this.edicionTaller() === TODOS;
    return this.talleresDeLaEdicion()
      .map((taller) => ({
        clave: taller.id,
        etiqueta: taller.titulo,
        detalle: todas ? titulos.get(taller.fkWorkshop) : undefined,
        valor: cuentas.get(taller.id) ?? 0,
      }))
      .sort((a, b) => b.valor - a.valor || a.etiqueta.localeCompare(b.etiqueta, 'es'));
  });

  private readonly usuarios = computed(() =>
    (this.datos.panel()?.usuarios ?? []).filter(
      (f) =>
        coincide(this.rol(), f.rol) &&
        coincide(this.estadoCuenta(), f.estado ? 'activa' : 'inactiva') &&
        coincide(this.edicionUsuario(), f.fkWorkshop === null ? 'ninguna' : String(f.fkWorkshop)),
    ),
  );
  protected readonly totalUsuarios = computed(() => sumar(this.usuarios()));
  protected readonly usuariosPorRol = computed<FilaBarra[]>(() =>
    ROLES.filter((r) => coincide(this.rol(), r.valor)).map((r) => ({
      clave: r.valor,
      etiqueta: r.etiqueta,
      valor: sumar(this.usuarios().filter((f) => f.rol === r.valor)),
    })),
  );

  /** «Convocatorias abiertas»: las ediciones que hoy reciben postulaciones y las que reciben inscripciones. */
  protected readonly abiertas = computed(() => [
    {
      titulo: 'Postulaciones abiertas',
      icono: 'portapapeles',
      propio: true,
      ediciones: this.ediciones().filter((e) => e.postulacionesAbiertas),
      vacio: 'Ninguna edición recibe postulaciones',
    },
    {
      titulo: 'Inscripciones abiertas',
      icono: 'assignment_turned_in',
      propio: false,
      ediciones: this.ediciones().filter((e) => e.inscripcionesAbiertas),
      vacio: 'Ninguna edición recibe inscripciones',
    },
  ]);

  protected readonly edicionesFiltradas = computed<EdicionEstadistica[]>(() =>
    this.ediciones().filter((e) => coincide(this.visibilidad(), e.estado ? 'publica' : 'privada')),
  );

  private readonly archivos = computed(() =>
    (this.datos.panel()?.archivos ?? []).filter((f) => coincide(this.actividad(), f.actividad ?? 'edicion')),
  );
  protected readonly totalArchivos = computed(() => sumar(this.archivos()));
  protected readonly archivosPorEdicion = computed(() => this.porEdicion(this.archivos()));

  protected readonly totalFotos = computed(() => sumar(this.datos.panel()?.fotos ?? []));
  protected readonly fotosPorEdicion = computed(() => this.porEdicion(this.datos.panel()?.fotos ?? []));

  // ─── Participación en vivo (la sala de cada exposición) ───────────────

  private readonly exposicionesVivo = computed(() =>
    (this.datos.panel()?.vivo ?? []).filter((v) => coincide(this.edicionVivo(), String(v.fkWorkshop))),
  );
  protected readonly unidadVivo = computed(() => UNIDADES[this.medidaVivo() as MedidaVivo]);
  protected readonly totalVivo = computed(() => {
    const medida = this.medidaVivo() as MedidaVivo;
    return this.exposicionesVivo().reduce((suma, v) => suma + v[medida], 0);
  });
  /** Las exposiciones con más participación, primero; la edición al lado si se ven todas. */
  protected readonly vivoPorExposicion = computed<FilaBarra[]>(() => {
    const medida = this.medidaVivo() as MedidaVivo;
    const titulos = new Map(this.ediciones().map((e) => [e.id, e.titulo]));
    const todas = this.edicionVivo() === TODOS;
    return this.exposicionesVivo()
      .map((v) => ({
        clave: v.fkExposicion,
        etiqueta: v.titulo,
        detalle: todas ? titulos.get(v.fkWorkshop) : undefined,
        valor: v[medida],
      }))
      .sort((a, b) => b.valor - a.valor || a.etiqueta.localeCompare(b.etiqueta, 'es'));
  });

  protected readonly indicadores = computed<Indicador[]>(() => {
    const panel = this.datos.panel();
    if (!panel) return [];
    const publicas = panel.ediciones.filter((e) => e.estado).length;
    const activas = sumar(panel.usuarios.filter((u) => u.estado));
    const talleresConInscritos = new Set(panel.inscripcionesTaller.map((f) => f.fkTaller)).size;
    const inscripcionesAbiertas = panel.ediciones.filter((e) => e.inscripcionesAbiertas).length;
    const postulacionesAbiertas = panel.ediciones.filter((e) => e.postulacionesAbiertas).length;
    const talleresAbiertos = panel.talleres.filter((t) => t.inscripcionesAbiertas).length;
    const preguntasVivo = panel.vivo.reduce((suma, v) => suma + v.preguntas, 0);
    const respondidasVivo = panel.vivo.reduce((suma, v) => suma + v.respondidas, 0);
    const estrellasVivo = panel.vivo.reduce((suma, v) => suma + v.estrellas, 0);
    return [
      {
        seccion: 'estadistica-inscripciones', etiqueta: 'Inscripciones a ediciones', valor: sumar(panel.inscripciones),
        detalle: 'personas inscritas en los workshops', icono: 'assignment_turned_in', propio: false,
      },
      {
        seccion: 'estadistica-abiertas', etiqueta: 'Inscripciones a ediciones abiertas', valor: inscripcionesAbiertas,
        detalle: `${inscripcionesAbiertas === 1 ? 'edición recibe' : 'ediciones reciben'} inscripciones`,
        icono: 'assignment_turned_in', propio: false,
      },
      {
        seccion: 'estadistica-postulaciones', etiqueta: 'Postulaciones', valor: sumar(panel.postulaciones),
        detalle: 'propuestas recibidas', icono: 'portapapeles', propio: true,
      },
      {
        seccion: 'estadistica-abiertas', etiqueta: 'Postulaciones abiertas', valor: postulacionesAbiertas,
        detalle: `${postulacionesAbiertas === 1 ? 'edición recibe' : 'ediciones reciben'} propuestas`,
        icono: 'portapapeles', propio: true,
      },
      {
        seccion: 'estadistica-exposiciones', etiqueta: 'Exposiciones', valor: sumar(panel.exposiciones),
        detalle: 'en todas las ediciones', icono: 'exposicion', propio: true,
      },
      {
        seccion: 'estadistica-talleres', etiqueta: 'Talleres', valor: panel.talleres.length,
        detalle: 'en todas las ediciones', icono: 'taller', propio: true,
      },
      {
        seccion: 'estadistica-inscripciones-taller', etiqueta: 'Inscripciones a talleres', valor: sumar(panel.inscripcionesTaller),
        detalle: `en ${enCifras(talleresConInscritos)} ${talleresConInscritos === 1 ? 'taller' : 'talleres'}`,
        icono: 'chair_alt', propio: false,
      },
      {
        seccion: 'estadistica-talleres', etiqueta: 'Inscripciones a talleres abiertas', valor: talleresAbiertos,
        detalle: `${talleresAbiertos === 1 ? 'taller recibe' : 'talleres reciben'} inscripciones`,
        icono: 'chair_alt', propio: false,
      },
      {
        seccion: 'estadistica-usuarios', etiqueta: 'Usuarios', valor: sumar(panel.usuarios),
        detalle: `${enCifras(activas)} ${activas === 1 ? 'cuenta activa' : 'cuentas activas'}`, icono: 'manage_accounts', propio: false,
      },
      {
        seccion: 'estadistica-ediciones', etiqueta: 'Ediciones', valor: panel.ediciones.length,
        detalle: `${enCifras(publicas)} públicas · ${enCifras(panel.ediciones.length - publicas)} privadas`,
        icono: 'calendario', propio: true,
      },
      {
        seccion: 'estadistica-archivos', etiqueta: 'Archivos del repositorio', valor: sumar(panel.archivos),
        detalle: 'documentos de talleres y exposiciones', icono: 'description', propio: false,
      },
      {
        seccion: 'estadistica-fotos', etiqueta: 'Fotos de galería', valor: sumar(panel.fotos),
        detalle: 'en las galerías de los workshops', icono: 'photo_library', propio: false,
      },
      {
        seccion: 'estadistica-vivo', etiqueta: 'Preguntas en vivo', valor: preguntasVivo,
        detalle: `${enCifras(respondidasVivo)} ${respondidasVivo === 1 ? 'respondida' : 'respondidas'}`,
        icono: 'live_tv', propio: false,
      },
      {
        seccion: 'estadistica-vivo', etiqueta: 'Estrellas', valor: estrellasVivo,
        detalle: 'dadas a las exposiciones en vivo', icono: 'star', propio: false,
      },
    ];
  });

  protected irA(seccion: string): void {
    const suave = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById(seccion)?.scrollIntoView({ behavior: suave ? 'smooth' : 'auto', block: 'start' });
  }
}
