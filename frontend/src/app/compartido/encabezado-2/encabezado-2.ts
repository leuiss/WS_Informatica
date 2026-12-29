import { Component, input } from '@angular/core';

/**
 * La cabecera de `/ediciones`, `/repositorio`, la galería de una edición
 * (`/workshop/:slug/galeria`), la página de un taller y la de una exposición
 * y el formulario de postulación: una franja azul a todo el ancho bajo la
 * barra de navegación, con el título «Workshop de informática» de la portada
 * a la izquierda y el de la página en medio. Se define entera aquí; su alto
 * es `--ws-alto-encabezado-2`, de styles.scss.
 */
@Component({
  selector: 'app-encabezado-2',
  templateUrl: './encabezado-2.html',
  styleUrl: './encabezado-2.scss',
})
export class Encabezado2 {
  /** El título de la página: va en el centro del panel. */
  readonly titulo = input.required<string>();
}
