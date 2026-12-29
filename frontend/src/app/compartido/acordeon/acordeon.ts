import { Component, input, output } from '@angular/core';

/** Para que cada acordeón tenga su propio id de cuerpo (`aria-controls`). */
let siguiente = 0;

/**
 * Una edición en un acordeón con forma de carpeta: el nombre en una pestaña
 * azul, a la derecha, que es lo único que la despliega o pliega, cuántos
 * elementos tiene («26 inscritos», «3 postulaciones») como texto a la
 * izquierda, y debajo, al
 * desplegarla, lo que ponga quien la usa; plegada, queda el borde de la
 * carpeta. Lo comparten `/repositorio`, `/admin/postulaciones` y
 * `/admin/inscripciones`, para que se vean iguales.
 *
 * Desplegada o no lo decide la página, que es quien sabe, por ejemplo, que una
 * búsqueda tiene que abrir las ediciones donde encontró algo. Lo de dentro
 * conviene que la página lo ponga también bajo un `@if`: el contenido
 * proyectado se crea aunque la carpeta esté plegada.
 */
@Component({
  selector: 'app-acordeon',
  templateUrl: './acordeon.html',
  styleUrl: './acordeon.scss',
})
export class Acordeon {
  readonly nombre = input.required<string>();
  readonly total = input.required<number>();
  /** Lo que se cuenta, detrás del número: «inscritos», «postulaciones»… */
  readonly etiqueta = input.required<string>();
  readonly abierta = input.required<boolean>();

  /** Se pulsó la pestaña: la página despliega o pliega. */
  readonly alternar = output<void>();

  protected readonly idCuerpo = `acordeon-${++siguiente}`;
}
