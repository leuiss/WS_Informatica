import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { BloqueoEdicion } from '../../core/servicios/bloqueo-edicion';

@Component({
  selector: 'app-sin-permiso',
  imports: [RouterLink, MatButtonModule, MatIconModule],
  templateUrl: './sin-permiso.html',
  styleUrl: './sin-permiso.scss',
})
export class SinPermiso {
  /** Cambiar de cuenta deja el modo edición: con cambios pendientes no se puede. */
  protected readonly bloqueo = inject(BloqueoEdicion);
}
