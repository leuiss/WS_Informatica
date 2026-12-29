import { Injectable, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { NEVER, Observable, map, of } from 'rxjs';
import { SelectorCuenta } from './selector-cuenta';

const CLAVE_CUENTA = 'workshop.cuenta-local';

@Injectable()
export class SesionLocal {
  private readonly dialogo = inject(MatDialog);
  private cuenta = leerCuenta();

  readonly isLoading$ = of(false);
  readonly isAuthenticated$ = of(this.cuenta !== null);
  readonly error$: Observable<Error> = NEVER;

  getTokenSilently(): Promise<string> {
    return this.cuenta ? Promise.resolve(this.cuenta) : Promise.reject(new Error('Sin sesión local'));
  }

  loginWithRedirect(): Observable<void> {
    return this.elegirCuenta().pipe(
      map((correo) => {
        if (correo) window.location.assign('/');
      }),
    );
  }

  loginWithPopup(): Observable<void> {
    return this.elegirCuenta().pipe(map(() => undefined));
  }

  logout(opciones?: { logoutParams?: { returnTo?: string } }): Observable<void> {
    this.guardar(null);
    window.location.assign(opciones?.logoutParams?.returnTo ?? '/');
    return of(undefined);
  }

  private elegirCuenta(): Observable<string | undefined> {
    return this.dialogo
      .open<SelectorCuenta, string | null, string>(SelectorCuenta, {
        data: this.cuenta,
        width: '480px',
        maxWidth: '92vw',
      })
      .afterClosed()
      .pipe(
        map((correo) => {
          if (correo) this.guardar(correo);
          return correo;
        }),
      );
  }

  private guardar(correo: string | null): void {
    this.cuenta = correo;
    try {
      if (correo) localStorage.setItem(CLAVE_CUENTA, correo);
      else localStorage.removeItem(CLAVE_CUENTA);
    } catch {
      return;
    }
  }
}

function leerCuenta(): string | null {
  try {
    return localStorage.getItem(CLAVE_CUENTA);
  } catch {
    return null;
  }
}
