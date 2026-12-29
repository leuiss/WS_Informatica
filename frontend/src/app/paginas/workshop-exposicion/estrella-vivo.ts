import { Component, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { MatTooltipModule } from '@angular/material/tooltip';
import { EstadoSala } from './estado-sala';

/**
 * La estrella de la exposición, en la esquina superior derecha de su tarjeta:
 * el contador y, con la sala en vivo abierta, el botón para dar o quitar la
 * tuya. Solo en la página de la exposición, no en la de su edición. Comparte la
 * sala con el panel de las preguntas, pero no se enseña siempre como él: ver
 * `EstadoSala.estrellaVisible`.
 */
@Component({
  selector: 'app-estrella-vivo',
  imports: [MatIconModule, MatTooltipModule],
  template: `
    @if (estado.estrellaVisible()) {
      @let sala = estado.sala()!;
      <button type="button" class="estrella" [class.estrella--dada]="sala.miEstrella"
              (click)="estado.alternarEstrella()" [disabled]="!sala.salaAbierta || estado.cambiandoEstrella()"
              [attr.aria-pressed]="sala.salaAbierta ? sala.miEstrella : null"
              [matTooltip]="!sala.salaAbierta ? 'Las estrellas se dan con la sala en vivo abierta'
                : sala.miEstrella ? 'Quitar tu estrella' : 'Dar una estrella a esta exposición'"
              [attr.aria-label]="sala.estrellas + (sala.estrellas === 1 ? ' estrella' : ' estrellas') +
                (sala.salaAbierta ? (sala.miEstrella ? '. Quitar tu estrella' : '. Dar una estrella') : '')">
        <mat-icon aria-hidden="true">star</mat-icon>
        <span>{{ sala.estrellas }}</span>
      </button>
    }
  `,
  styles: `
    :host { display: block; }
    :host:empty { display: none; }

    .estrella {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 6px 14px;
      /* Sin borde: al pasar por encima y con la estrella dada, cambia el fondo. */
      border: 0;
      border-radius: 99px;
      background: var(--ws-blanco);
      color: var(--ws-negro-leve);
      font: inherit;
      font-weight: 700;
      cursor: pointer;
      transition: background-color 0.15s ease;
    }

    .estrella mat-icon { color: var(--ws-gris-tenue-2); }

    .estrella:not(:disabled):hover { background: color-mix(in srgb, var(--ws-amarillo) 10%, var(--ws-blanco)); }
    .estrella:focus-visible { outline: 2px solid var(--ws-negro-leve); outline-offset: 2px; }
    .estrella:disabled { cursor: default; }

    .estrella--dada,
    .estrella--dada:not(:disabled):hover {
      background: color-mix(in srgb, var(--ws-amarillo) 18%, var(--ws-blanco));
    }

    .estrella--dada mat-icon { color: var(--ws-amarillo-oscuro); }
  `,
})
export class EstrellaVivo {
  protected readonly estado = inject(EstadoSala);
}
