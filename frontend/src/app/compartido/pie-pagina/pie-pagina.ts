import { Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { Contenido } from '../../core/servicios/contenido';

interface Red {
  nombre: string;
  url: string;
}

/**
 * Pie de toda la web: contacto, redes y créditos, leídos de `contenidos`
 * (claves `pie.*`).
 *
 * El modo edición no lo toca: se editará desde una página propia, todavía por
 * diseñar. Hasta entonces sus textos solo cambian desde la API.
 */
@Component({
  selector: 'app-pie-pagina',
  imports: [MatIconModule],
  templateUrl: './pie-pagina.html',
  styleUrl: './pie-pagina.scss',
})
export class PiePagina {
  private readonly contenido = inject(Contenido);

  protected readonly anio = new Date().getFullYear();

  /** Líneas de las columnas de texto, para no repetir marcado. */
  protected readonly lineasContacto = [
    { n: 1, icono: 'direccion' },
    { n: 2, icono: 'edificio' },
    { n: 3, icono: 'telefono' },
    { n: 4, icono: 'correo' },
    { n: 5, icono: 'localidad' },
  ] as const;
  protected readonly lineasWorkshop = [1, 2, 3, 4] as const;

  protected texto(clave: string): string {
    return this.contenido.obtener(clave);
  }

  /**
   * Los enlaces de redes van como una lista JSON en una sola clave de
   * `contenidos` (`pie.redes.lista`), para poder agregar y quitar filas sin
   * cambiar el esquema.
   */
  protected readonly redes = computed<Red[]>(() => {
    try {
      const lista = JSON.parse(this.contenido.obtener('pie.redes.lista'));
      return Array.isArray(lista) ? (lista as Red[]) : [];
    } catch {
      return [];
    }
  });

  protected iconoDe(url: string): string {
    let dominio = '';
    try {
      dominio = new URL(url).hostname.toLowerCase();
    } catch {
      return 'web';
    }
    if (/(^|\.)facebook\.com$/.test(dominio)) return 'facebook';
    if (/(^|\.)instagram\.com$/.test(dominio)) return 'instagram';
    if (/(^|\.)(youtube\.com|youtu\.be)$/.test(dominio)) return 'youtube';
    return 'web';
  }
}
