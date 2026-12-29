import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Borrador } from './borrador';
import { API, Sobre, mensajeDeError, pedir } from './api';

// Las claves de medios globales comparten tabla con los textos, pero no son textos: las lee y guarda "Medios", y aquí no cuentan como cambios
export const PREFIJO_MEDIO = 'medio.';

/** Textos de fábrica: lo que se ve mientras nadie los cambie. */
const TEXTOS_BASE: Record<string, string> = {
  // "Workshop de informática", "¿En qué consiste…?"" (el título y su texto), "Invitación abierta a", "¿Por qué participar?"", "Auspiciadores destacados" y "¡Años de historia!" no están aquí:
  // van escritos en inicio.html, porque no se editan ni desde la base de datos.

  // Los títulos de sección llevan el sufijo `.titulo` para distinguirlos del párrafo de su misma sección
  'inicio.que-es.p2': 'El evento está abierto a todas las personas interesadas en conectar con el mundo profesional, ampliar sus conocimientos y explorar las últimas tendencias e innovaciones tecnológicas.',

  'inicio.charlas.titulo': 'Charlas',
  'inicio.talleres.titulo': 'Talleres',

  // ¿Por qué participar?
  'inicio.razon.1.titulo': 'Conexión Profesional',
  'inicio.razon.1.texto': 'Conoce a profesionales del sector tecnológico y amplía tus oportunidades laborales',
  'inicio.razon.2.titulo': 'Últimas tendencias',
  'inicio.razon.2.texto': 'Mantente al día con las últimas tecnologías y metodologías de la industria',
  'inicio.razon.3.titulo': 'Premiamos tu participación',
  'inicio.razon.3.texto': 'Tu asistencia te da la oportunidad de participar en sorteos y de ganar increíbles premios',

  // Las tres cifras de "¡Años de historia!". Sus etiquetas son
  // fijas: están en `cifras` de inicio.ts.
  'inicio.cifra.1.valor': '+12',
  'inicio.cifra.2.valor': '+25',
  'inicio.cifra.3.valor': '+150',
  'inicio.historia': 'Desde su primera edición realizada en el año 2014, el Workshop de Informática de la Universidad Austral de Chile se ha consolidado como una instancia de gran valor académico, que promueve el intercambio de conocimientos, experiencias y ofrece un espacio de encuentro y colaboración entre investigadores, académicos, profesionales y estudiantes del área',

  // ── Logos de la portada del inicio (panel-logos): su texto alternativo, que
  // es también el nombre del enlace para un lector de pantalla. Sin estos, el
  // `alt` quedaba en un espacio y los dos enlaces no tenían nombre.
  'marca.izquierda.linea1': 'Universidad Austral',
  'marca.izquierda.linea2': 'de Chile',
  'marca.derecha.linea1': 'Ingeniería Civil',
  'marca.derecha.linea2': 'en Informática',

  // ── Página de cada edición
  // Encima de la temporada y el año («Primavera 2025»), en la cabecera.
  'workshop.titulo': 'Workshop',

  // ── Pie de página
  'pie.contacto.titulo': 'Ubicación y contacto',
  'pie.contacto.linea1': 'General Lagos 2086, Campus Miraflores',
  'pie.contacto.linea2': 'Edificio 10.000',
  'pie.contacto.linea3': 'Fono: +56 (63) 2 221427',
  'pie.contacto.linea4': 'Correo: instituto@inf.uach.cl',
  'pie.contacto.linea5': 'Valdivia, Chile',

  'pie.redes.titulo': 'Nuestras redes',
  'pie.redes.lista': JSON.stringify([
    { nombre: 'Facebook', url: 'https://www.facebook.com/UAChInformatica' },
    { nombre: 'Instagram', url: 'https://www.instagram.com/wiuach/' },
    { nombre: 'Youtube', url: 'https://www.youtube.com/@institutodeinformaticauach8797' },
    { nombre: 'Sitio UACh', url: 'https://www.uach.cl' },
  ]),

  'pie.workshop.titulo': 'Sobre el workshop',
  'pie.workshop.linea1': 'Evento organizado por la Escuela',
  'pie.workshop.linea2': 'de Ingeniería Civil en Informática',
  'pie.workshop.linea3': 'y el Instituto de Informática de la',
  'pie.workshop.linea4': 'Universidad Austral de Chile, Valdivia',

  'pie.legal': 'Workshop de Informática - Universidad Austral de Chile',
};

/** Un campo por texto, para que el borrador compare. */
function retrato(textos: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(textos).map(([clave, texto]) => [`texto:${clave}`, texto]));
}

/**
 * Contenido editable de la plataforma: los textos de inicio, encabezado y pie.
 *
 * La tabla `contenidos` solo guarda lo que alguien cambió; lo demás sale de
 * `TEXTOS_BASE`. Un valor `null` en la tabla significa «volver al de fábrica».
 */
@Injectable({ providedIn: 'root' })
export class Contenido {
  private readonly http = inject(HttpClient);
  private readonly borrador = inject(Borrador);

  /** Filas de `contenidos` tal como están en el servidor. */
  private readonly servidor = signal<Record<string, string | null>>({});
  /** Textos cambiados en pantalla y todavía sin guardar. */
  private readonly pendientes = signal<Record<string, string>>({});

  /** Los textos confirmados: los de fábrica con lo guardado encima. */
  private readonly confirmados = computed(() => {
    const textos = { ...TEXTOS_BASE };
    for (const [clave, valor] of Object.entries(this.servidor())) {
      if (valor !== null && !clave.startsWith(PREFIJO_MEDIO)) textos[clave] = valor;
    }
    return textos;
  });

  constructor() {
    this.borrador.registrar({
      base: () => retrato(this.confirmados()),
      actual: () => retrato({ ...this.confirmados(), ...this.pendientes() }),
      persistir: () => this.persistir(),
      descartar: () => this.pendientes.set({}),
    });
    void this.cargar();
  }

  obtener(clave: string): string {
    return this.pendientes()[clave] ?? this.confirmados()[clave] ?? '';
  }

  guardar(clave: string, valor: string): void {
    this.pendientes.update((textos) => ({ ...textos, [clave]: valor }));
  }

  /** Valor guardado de una clave, sin textos de fábrica. Lo usa `Medios`. */
  valorServidor(clave: string): string | null {
    return this.servidor()[clave] ?? null;
  }

  /**
   * Guarda claves sin pasar por los pendientes de texto: así guarda `Medios`
   * sus referencias, que viven en la misma tabla.
   */
  async guardarDirecto(cambios: Record<string, string | null>): Promise<void> {
    this.servidor.set(
      await pedir(this.http.put<Sobre<Record<string, string | null>>>(`${API}/contenido`, cambios)),
    );
  }

  private async cargar(): Promise<void> {
    try {
      this.servidor.set(await pedir(this.http.get<Sobre<Record<string, string | null>>>(`${API}/contenido`)));
    } catch (error) {
      // Sin conexión la página sigue funcionando con los textos de fábrica.
      console.error('[Contenido] No se pudieron cargar los textos:', error);
    }
  }

  private async persistir(): Promise<void> {
    const confirmados = this.confirmados();
    // Solo lo que de verdad cambió: escribir y volver a dejarlo igual no viaja.
    const cambios = Object.fromEntries(
      Object.entries(this.pendientes()).filter(([clave, valor]) => valor !== confirmados[clave]),
    );

    if (Object.keys(cambios).length) {
      try {
        await this.guardarDirecto(cambios);
      } catch (error) {
        throw new Error(`No se pudieron guardar los textos: ${mensajeDeError(error, 'error desconocido')}`);
      }
    }
    this.pendientes.set({});
  }
}
