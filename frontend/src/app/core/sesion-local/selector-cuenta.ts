import { Component, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { environment } from '../../../environments/environment';
import { ROLES, Rol } from '../modelos';

interface CuentaLocal {
  id: number;
  nombreApellido: string;
  correo: string;
  rol: Rol;
}

@Component({
  selector: 'app-selector-cuenta',
  imports: [MatDialogModule, MatButtonModule],
  templateUrl: './selector-cuenta.html',
  styleUrl: './selector-cuenta.scss',
})
export class SelectorCuenta {
  protected readonly actual = inject<string | null>(MAT_DIALOG_DATA);
  protected readonly cuentas = signal<CuentaLocal[] | null>(null);
  protected readonly error = signal('');

  constructor() {
    inject(HttpClient)
      .get<{ datos: CuentaLocal[] }>(`${environment.apiUrl}/auth/local/cuentas`)
      .subscribe({
        next: ({ datos }) => this.cuentas.set(datos),
        error: (error: HttpErrorResponse) =>
          this.error.set(
            error.status === 404
              ? 'La API no está en modo local: pon MODO_LOCAL=true en el .env y reinicia el backend.'
              : 'No se pudo contactar con la API. Comprueba que el backend esté en marcha.',
          ),
      });
  }

  protected etiqueta(rol: Rol): string {
    return ROLES.find((r) => r.valor === rol)?.etiqueta ?? rol;
  }
}
