import { HttpErrorResponse } from '@angular/common/http';
import { Observable, firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

/** Base de todas las rutas de la API. */
export const API = environment.apiUrl;

/** Todas las respuestas de la API llegan envueltas por su interceptor. */
export interface Sobre<T> {
  datos: T;
}

/** Espera una respuesta de la API y devuelve lo que trae dentro del sobre. */
export async function pedir<T>(peticion: Observable<Sobre<T>>): Promise<T> {
  return (await firstValueFrom(peticion)).datos;
}

/**
 * Texto legible de un error, para enseñarlo tal cual en un aviso.
 *
 * El backend envuelve sus errores como `{ error: { mensaje } }`, y ese texto
 * ya está escrito para quien usa la plataforma. Sin conexión, `status` es 0 y
 * no hay mensaje que leer.
 */
export function mensajeDeError(error: unknown, porDefecto: string): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0) return 'No hay conexión con el servidor.';
    return error.error?.error?.mensaje ?? porDefecto;
  }
  return error instanceof Error && error.message ? error.message : porDefecto;
}

export function esNoEncontrado(error: unknown): boolean {
  return error instanceof HttpErrorResponse && error.status === 404;
}

export async function borrar(peticion: Observable<unknown>): Promise<void> {
  try {
    await firstValueFrom(peticion);
  } catch (error) {
    if (!esNoEncontrado(error)) throw error;
  }
}
