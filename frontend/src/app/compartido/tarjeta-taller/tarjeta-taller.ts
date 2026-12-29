import { Component, LOCALE_ID, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { Workshops } from '../../core/servicios/workshops';
import { Medios } from '../../core/servicios/medios';
import { formatoEnChile } from '../../core/utilidades/fechas';
import { MAXIMOS_TALLER, MINIMOS_TALLER, Taller, Usuario } from '../../core/modelos';
import { CampoEditable } from '../campo-editable/campo-editable';
import { MarcoMedio } from '../marco-medio/marco-medio';

/**
 * Tarjeta de un taller: a la izquierda la fecha, como en una agenda, con la hora y el lugar; en medio el título, los
 * talleristas, el resumen y los temas; y en el listado, a la derecha, los
 * cupos y el paso a su página. La comparten el listado de la edición y la
 * página del taller, para que el taller se vea igual en los dos sitios.
 *
 * Lo que es de la edición —quitar el taller, asignarlo a una cuenta— no lo
 * decide la tarjeta: lo pide quien la usa con `quitable` y `asignables`.
 */
@Component({
  selector: 'app-tarjeta-taller',
  imports: [
    RouterLink, MatButtonModule, MatIconModule, MatSelectModule, MatTooltipModule,
    CampoEditable, MarcoMedio,
  ],
  templateUrl: './tarjeta-taller.html',
  styleUrl: './tarjeta-taller.scss',
})
export class TarjetaTaller {
  readonly taller = input.required<Taller>();
  /** Campos editables en su sitio. El permiso lo comprueba quien la usa. */
  readonly editando = input(false);
  /** Panel de la derecha del listado: los cupos y el paso a su página. */
  readonly conPanel = input(false);
  /** En la página del taller, su título es el encabezado principal. */
  readonly nivelTitulo = input<1 | 3>(3);
  /** Cuentas a las que se puede asignar; sin lista no hay selector. */
  readonly asignables = input<Usuario[] | null>(null);
  /** Solo el listado de la edición quita talleres. */
  readonly quitable = input(false);

  readonly asignar = output<number | null>();
  readonly quitar = output<void>();

  private readonly servicio = inject(Workshops);
  private readonly medios = inject(Medios);
  private readonly locale = inject(LOCALE_ID);

  /** Los mismos mínimos que cuenta el guardado: lo resaltado es lo que bloquea. */
  protected readonly minimos = MINIMOS_TALLER;
  protected readonly maximos = MAXIMOS_TALLER;

  /**
   * Fotos fuera de edición: una, o dos si el taller lo dictan dos personas. Es
   * solo visual: el encargado del taller sigue siendo una cuenta.
   */
  protected readonly fotosVisibles = computed(() => {
    const id = this.taller().id;
    return this.medios.fotosVisibles([`taller.${id}.foto`, `taller.${id}.foto2`]);
  });

  /**
   * La fecha en trozos, para la columna de agenda: «LUNES», «17», «NOV 2025»
   * y «15:50 h». Sin fecha, `null`: la columna dice «Por definir». En modo
   * edición se ve al día lo que se va escribiendo.
   */
  protected readonly fechaAgenda = computed(() => {
    const fecha = this.taller().fecha;
    if (!fecha) return null;
    const formato = (patron: string) => formatoEnChile(fecha, patron, this.locale);
    return {
      semana: formato('EEEE').toUpperCase(),
      dia: formato('d'),
      // `MMM` lleva punto en español («nov.»): el diseño lo quita.
      mes: `${formato('MMM').replace('.', '')} ${formato('y')}`.toUpperCase(),
      hora: `${formato('HH:mm')} h`,
    };
  });

  /**
   * El lugar en dos líneas, como «Sala Mancera» / «Edificio 10.000»: se parte
   * por la primera coma. Sin coma va en una, y sin lugar, «Por definir».
   */
  protected readonly lineasLugar = computed(() => {
    const lugar = this.taller().lugar?.trim();
    if (!lugar) return ['Por definir'];
    const coma = lugar.indexOf(',');
    return coma < 0 ? [lugar] : [lugar.slice(0, coma).trim(), lugar.slice(coma + 1).trim()];
  });

  /** Lo ocupado, de 0 a 100, para la barra. */
  protected readonly porcentajeCupos = computed(() => {
    const { inscritos, maxCupos } = this.taller();
    return maxCupos > 0 ? Math.min(100, (inscritos / maxCupos) * 100) : 0;
  });

  /** Sin cupos libres: el contador pasa a rojo. */
  protected readonly cuposLlenos = computed(() => {
    const { inscritos, maxCupos } = this.taller();
    return maxCupos > 0 && inscritos >= maxCupos;
  });

  protected actualizar(campo: keyof Taller, valor: string): void {
    // Una fecha o un lugar borrados vuelven a «Por definir»: se guardan como nulo.
    const cambio = campo === 'fecha' || campo === 'lugar' ? valor || null : valor;
    this.servicio.actualizarTaller(this.taller().id, { [campo]: cambio });
  }

  protected agregarEtiqueta(): void {
    if (this.taller().etiquetas.length >= this.maximos.etiquetas) return;
    this.servicio.agregarEtiqueta('talleres', this.taller().id);
  }

  protected actualizarEtiqueta(indice: number, texto: string): void {
    this.servicio.actualizarEtiqueta('talleres', this.taller().id, indice, texto);
  }

  protected quitarEtiqueta(indice: number): void {
    this.servicio.quitarEtiqueta('talleres', this.taller().id, indice);
  }
}
