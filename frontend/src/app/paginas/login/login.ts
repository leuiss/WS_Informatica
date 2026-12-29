import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Autenticacion } from '../../core/servicios/autenticacion';
import { environment } from '../../../environments/environment';

/**
 * El formulario de acceso vive en la página de Auth0, no aquí: esta pantalla
 * solo explica y da el botón. Tampoco ofrece registro, porque las cuentas
 * las crea el administrador.
 */
@Component({
  selector: 'app-login',
  imports: [MatButtonModule, MatIconModule],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class Login {
  protected readonly auth = inject(Autenticacion);
  protected readonly modoLocal = environment.modoLocal;
}
