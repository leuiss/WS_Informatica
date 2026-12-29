import { DestroyRef, Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Autenticacion } from './autenticacion';
import { Borrador } from './borrador';

/** Lo bastante para leer el motivo con calma. */
const DURACION_AVISO = 6000;

/**
 * Lo que impide abandonar el modo edición a medias.
 *
 * Con el modo edición activo, ni recargar la página ni el botón «atrás» del
 * navegador sacan de ella: hay que desactivarlo antes. Y no se desactiva —ni
 * se cierra sesión, que lo desactiva— mientras haya cambios sin guardar o
 * campos por completar: hay que guardarlos o descartarlos. Así nada de lo
 * editado se pierde sin que la persona lo haya decidido.
 *
 * Moverse por la plataforma con sus propios enlaces sí se puede: lo pendiente
 * vive en los servicios, no en la página, y sigue en la barra de edición.
 */
@Injectable({ providedIn: 'root' })
export class BloqueoEdicion {
  private readonly auth = inject(Autenticacion);
  private readonly borrador = inject(Borrador);
  private readonly router = inject(Router);
  private readonly aviso = inject(MatSnackBar);

  /**
   * Un enlace de descarga abre una navegación que el navegador anuncia con
   * `beforeunload`, aunque la página no se vaya a ningún sitio: no debe
   * preguntar si se quiere salir.
   */
  private salidaPermitida = false;

  constructor() {
    const alPulsarTecla = (evento: KeyboardEvent) => this.alPulsarTecla(evento);
    const alSalir = (evento: BeforeUnloadEvent) => this.alSalir(evento);
    const alHacerClic = (evento: MouseEvent) => this.alHacerClic(evento);
    // En captura: llega antes que cualquier otro manejador de la página.
    window.addEventListener('keydown', alPulsarTecla, { capture: true });
    window.addEventListener('beforeunload', alSalir);
    document.addEventListener('click', alHacerClic, { capture: true });
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('keydown', alPulsarTecla, { capture: true });
      window.removeEventListener('beforeunload', alSalir);
      document.removeEventListener('click', alHacerClic, { capture: true });
    });
  }

  // ─── Salir del modo edición ───────────────────────────────────────────

  /** El botón del encabezado: activa el modo edición, o lo desactiva si se puede. */
  alternarModoEdicion(): void {
    if (this.auth.editando()) {
      this.salirDelModoEdicion();
    } else {
      this.auth.alternarModoEdicion();
    }
  }

  /** Desactiva el modo edición, salvo que algo lo impida: entonces lo explica. */
  salirDelModoEdicion(): boolean {
    const motivo = this.motivoParaNoSalir('salir del modo edición');
    if (motivo) {
      this.avisar(motivo);
      return false;
    }
    this.auth.modoEdicion.set(false);
    return true;
  }

  /** Cerrar sesión desactiva el modo edición: con lo pendiente, tampoco se puede. */
  cerrarSesion(): void {
    if (this.puedeDejarElModoEdicion('cerrar sesión')) this.auth.cerrarSesion();
  }

  /** Igual que cerrar sesión: lleva a Auth0 y deja atrás esta página. */
  cambiarDeCuenta(): void {
    if (this.puedeDejarElModoEdicion('cambiar de cuenta')) this.auth.cambiarDeCuenta();
  }

  // ─── Botón «atrás» del navegador ──────────────────────────────────────

  /**
   * Lo consulta el guard de todas las rutas. Solo frena lo que llega del
   * historial del navegador («atrás», «adelante»), no los enlaces de la
   * plataforma. El router devuelve el historial a donde estaba
   * (`canceledNavigationResolution: 'computed'`).
   */
  permiteNavegarPorHistorial(): boolean {
    if (!this.auth.editando()) return true;
    if (this.router.currentNavigation()?.trigger !== 'popstate') return true;
    this.avisar(this.motivoParaQuedarse('volver atrás'));
    return false;
  }

  // ─── Internos ─────────────────────────────────────────────────────────

  /** F5, Ctrl+R y ⌘R: se detienen aquí, y la página explica por qué. */
  private alPulsarTecla(evento: KeyboardEvent): void {
    if (!this.auth.editando()) return;
    const recarga =
      evento.key === 'F5' || ((evento.ctrlKey || evento.metaKey) && evento.key.toLowerCase() === 'r');
    if (!recarga) return;
    evento.preventDefault();
    evento.stopPropagation();
    this.avisar(this.motivoParaQuedarse('recargar la página'));
  }

  /**
   * El botón de recargar del navegador, cerrar la pestaña o escribir otra
   * dirección. Ahí solo cabe el aviso propio del navegador, cuyo texto no se
   * puede cambiar; si la persona se queda, la página explica el motivo.
   */
  private alSalir(evento: BeforeUnloadEvent): void {
    if (!this.auth.editando() || this.salidaPermitida) return;
    evento.preventDefault();
    // Navegadores antiguos solo preguntan si `returnValue` lleva algo.
    evento.returnValue = '';
    // Los temporizadores esperan mientras el aviso está abierto: este solo
    // llega a ejecutarse si se elige quedarse.
    setTimeout(() => this.avisar(this.motivoParaQuedarse('recargar o salir de la página')));
  }

  private alHacerClic(evento: MouseEvent): void {
    const objetivo = evento.target as Element | null;
    if (!objetivo?.closest?.('a[download]')) return;
    this.salidaPermitida = true;
    setTimeout(() => (this.salidaPermitida = false), 1000);
  }

  /** Si no hay modo edición, o se puede desactivar, lo desactiva y deja seguir. */
  private puedeDejarElModoEdicion(accion: string): boolean {
    if (!this.auth.editando()) return true;
    const motivo = this.motivoParaNoSalir(accion);
    if (motivo) {
      this.avisar(motivo);
      return false;
    }
    this.auth.modoEdicion.set(false);
    return true;
  }

  /** Por qué no se puede dejar el modo edición, o `null` si se puede. */
  private motivoParaNoSalir(accion: string): string | null {
    if (this.borrador.guardando()) {
      return `Se están guardando los cambios: espera a que terminen antes de ${accion}.`;
    }
    const cambios = this.borrador.pendientes();
    const campos = this.borrador.porCompletar();
    if (campos) {
      return (
        `Tienes ${cambios} cambio(s) sin guardar y ${campos} campo(s) por completar. ` +
        `Complétalos y guarda, o descarta los cambios, antes de ${accion}.`
      );
    }
    if (cambios) {
      return `Tienes ${cambios} cambio(s) sin guardar. Guárdalos o descártalos antes de ${accion}.`;
    }
    return null;
  }

  /** Para recargar o volver atrás, primero hay que salir del modo edición. */
  private motivoParaQuedarse(accion: string): string {
    const cambios = this.borrador.pendientes();
    const pendientes = cambios
      ? ` Antes, guarda o descarta tus ${cambios} cambio(s) sin guardar.`
      : '';
    return `Estás en modo edición: desactívalo antes de ${accion}.${pendientes}`;
  }

  private avisar(mensaje: string): void {
    this.aviso.open(mensaje, 'Cerrar', { duration: DURACION_AVISO });
  }
}
