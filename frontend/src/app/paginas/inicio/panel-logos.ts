import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Autenticacion } from '../../core/servicios/autenticacion';
import { Contenido } from '../../core/servicios/contenido';
import { Medios } from '../../core/servicios/medios';
import { ANCHOS_MEDIO, urlReducida } from '../../core/utilidades/medio-reducido';

/** Las dos marcas: la UACh a la izquierda y la carrera a la derecha. */
type Lado = 'izquierda' | 'derecha';

/**
 * Adónde lleva cada logo. Fijos en el código: el modo edición cambia la
 * imagen del logo, no su enlace.
 */
const ENLACES: Record<Lado, string> = {
  izquierda: 'https://www.uach.cl',
  derecha: 'https://informatica.uach.cl/',
};

/**
 * Los dos logos de la portada del inicio, sobre el título: la UACh y la
 * carrera, uno al lado del otro, separados por una raya y sin panel detrás.
 * Su alto lo pone la portada con `--marcas-alto-logo` (inicio.scss). Antes
 * iban en el encabezado, que ahora solo lleva el menú.
 *
 * En el modo edición, el administrador cambia la imagen de cada uno (no su
 * enlace) o vuelve a la de fábrica.
 */
@Component({
  selector: 'app-panel-logos',
  imports: [MatButtonModule, MatIconModule, MatTooltipModule],
  templateUrl: './panel-logos.html',
  styleUrl: './panel-logos.scss',
})
export class PanelLogos {
  private readonly auth = inject(Autenticacion);
  private readonly contenido = inject(Contenido);
  private readonly medios = inject(Medios);

  protected readonly lados: readonly Lado[] = ['izquierda', 'derecha'];
  protected readonly enlaces = ENLACES;

  protected readonly editando = computed(
    () => this.auth.editando() && this.auth.puede('encabezado-pie.modificar'),
  );

  protected readonly error = signal('');
  /** «500 KB», para la ayuda del botón. */
  protected readonly limiteLogo = this.medios.limiteTexto('logo');

  protected logo(lado: Lado) {
    return this.medios.obtener(`marca.${lado}.logo`, 'logo');
  }

  /** Un logo subido, reducido: se enseña a unos 85 px de alto. */
  protected src(url: string): string {
    return urlReducida(url, ANCHOS_MEDIO.recuadro);
  }

  /**
   * ¿El logo visible es uno subido, o el que trae la plataforma de fábrica?
   * Solo el subido se puede quitar para volver al de fábrica. Los dos se
   * enseñan tal cual, sin filtros de color.
   */
  protected logoPropio(lado: Lado): boolean {
    return this.medios.esPropio(`marca.${lado}.logo`);
  }

  /** Solo alimenta el `alt` del logo y el respaldo por si no hubiera imagen. */
  protected texto(lado: Lado, linea: 1 | 2): string {
    return this.contenido.obtener(`marca.${lado}.linea${linea}`);
  }

  protected async subirLogo(lado: Lado, evento: Event): Promise<void> {
    const entrada = evento.target as HTMLInputElement;
    const archivo = entrada.files?.[0];
    if (!archivo) return;
    this.error.set(await this.medios.subir(`marca.${lado}.logo`, 'logo', archivo));
    entrada.value = '';
  }

  protected quitarLogo(lado: Lado): void {
    this.medios.quitar(`marca.${lado}.logo`);
    this.error.set('');
  }
}
