import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { CanActivateFn, CanDeactivateFn, Router, Routes } from '@angular/router';
import { Auth0ClientService, AuthService as Auth0 } from '@auth0/auth0-angular';
import { catchError, from, of, switchMap, take, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Autenticacion, MENSAJE_SESION_CADUCADA, SIN_AVISO_DE_SESION } from '../servicios/autenticacion';
import { BloqueoEdicion } from '../servicios/bloqueo-edicion';
import { Workshops } from '../servicios/workshops';
import { Accion } from '../modelos';

/**
 * Exige sesión iniciada.
 *
 * Espera a `sesionResuelta` porque al recargar la página Auth0 tarda un
 * instante en restaurar la sesión: sin esa espera, una ruta de administración
 * rebotaría a `/login` aunque la persona estuviera dentro.
 */
export const sesionGuard: CanActivateFn = async () => {
  const auth = inject(Autenticacion);
  const router = inject(Router);

  await auth.sesionResuelta;
  return auth.autenticado() ? true : router.createUrlTree(['/login']);
};

/** Exige un permiso concreto de la matriz RBAC. */
export const permisoGuard = (accion: Accion): CanActivateFn => {
  return async () => {
    const auth = inject(Autenticacion);
    const router = inject(Router);

    await auth.sesionResuelta;
    if (!auth.autenticado()) return router.createUrlTree(['/login']);
    return auth.puede(accion) ? true : router.createUrlTree(['/sin-permiso']);
  };
};

/**
 * `/organizacion` a secas lleva al tablero de la edición de quien entra: la
 * suya, si es colaborador u organizador; la última del orden, si es el
 * administrador, que puede cambiarla desde el propio tablero.
 */
export const organizacionPropiaGuard: CanActivateFn = async () => {
  const auth = inject(Autenticacion);
  const router = inject(Router);
  const workshops = inject(Workshops);

  await auth.sesionResuelta;
  if (!auth.autenticado()) return router.createUrlTree(['/login']);
  // La edición vinculada puede haber cambiado desde que inició sesión.
  await auth.actualizarPerfil();
  if (!auth.veOrganizacion()) return router.createUrlTree(['/sin-permiso']);

  const propia = auth.edicionVinculada();
  if (propia !== null) return router.createUrlTree(['/organizacion', propia]);

  await workshops.primeraLista;
  const ultima = workshops.todasLasEdiciones()[0];
  return ultima ? router.createUrlTree(['/organizacion', ultima.id]) : router.createUrlTree(['/admin/ediciones']);
};

/** Con el modo edición activo, los botones «atrás» y «adelante» del navegador no sacan de la página. */
export const historialEnEdicionGuard: CanDeactivateFn<unknown> = () =>
  inject(BloqueoEdicion).permiteNavegarPorHistorial();

/**
 * Pone `historialEnEdicionGuard` en todas las rutas que pintan una página, a
 * cualquier profundidad. Va en cada una porque un `canDeactivate` solo se
 * consulta al dejar la ruta en la que está: en una ruta padre no frenaría el
 * paso entre dos de sus hijas.
 */
export function conBloqueoDeHistorial(rutas: Routes): Routes {
  return rutas.map((ruta) => ({
    ...ruta,
    ...(ruta.children ? { children: conBloqueoDeHistorial(ruta.children) } : {}),
    ...(ruta.component || ruta.loadComponent
      ? { canDeactivate: [...(ruta.canDeactivate ?? []), historialEnEdicionGuard] }
      : {}),
  }));
}

export const tokenDeSesionInterceptor: HttpInterceptorFn = (peticion, siguiente) => {
  if (!peticion.url.startsWith(environment.apiUrl)) return siguiente(peticion);
  const auth0 = inject(Auth0);
  const cliente = inject(Auth0ClientService);
  return auth0.isAuthenticated$.pipe(
    take(1),
    switchMap((conectado) =>
      conectado ? from(cliente.getTokenSilently()).pipe(catchError(() => of(null))) : of(null),
    ),
    switchMap((token) =>
      siguiente(token ? peticion.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : peticion),
    ),
  );
};

export const sesionCaducadaInterceptor: HttpInterceptorFn = (peticion, siguiente) => {
  const auth = inject(Autenticacion);
  return siguiente(peticion).pipe(
    catchError((error: unknown) => {
      if (
        !(error instanceof HttpErrorResponse) ||
        error.status !== 401 ||
        !peticion.url.startsWith(environment.apiUrl) ||
        !auth.autenticado() ||
        // Una petición que la persona no pidió no la interrumpe con el aviso.
        peticion.context.get(SIN_AVISO_DE_SESION)
      ) {
        return throwError(() => error);
      }
      auth.marcarSesionCaducada();
      return throwError(() => new HttpErrorResponse({
        error: { error: { mensaje: MENSAJE_SESION_CADUCADA } },
        headers: error.headers,
        status: error.status,
        statusText: error.statusText,
        url: error.url ?? undefined,
      }));
    }),
  );
};
