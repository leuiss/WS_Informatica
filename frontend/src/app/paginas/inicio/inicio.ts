import { Component, ElementRef, afterRenderEffect, computed, inject, viewChild, viewChildren } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MarcoMedio } from '../../compartido/marco-medio/marco-medio';
import { Aparecer, Conteo } from '../../compartido/animaciones/animaciones';
import { PanelLogos } from './panel-logos';
import { CarruselAuspiciadores } from './carrusel-auspiciadores';
import { PostulacionWorkshop } from './postulacion-workshop';
import { Auspiciadores } from '../../core/servicios/auspiciadores';
import { Autenticacion } from '../../core/servicios/autenticacion';
import { Contenido } from '../../core/servicios/contenido';
import { MAXIMOS_CONTENIDO, largoDeTexto } from '../../core/modelos';

const LETRA_QUE_ES = { minima: 16, maxima: 32 };
const TEXTO_JUNTO_AL_VIDEO = '(min-width: 901px)';

/**
 * Lleva a otro párrafo la letra que se calculó para «¿En qué consiste…?»: así
 * el de «Invitación abierta» y los de «¿Por qué participar?» miden siempre lo mismo. Sin letra calculada (en un
 * teléfono), los dos vuelven a la de fábrica (`--que-es-letra` en inicio.scss).
 */
function copiarLetraQueEs(origen: HTMLElement, destino: HTMLElement): void {
  const letra = origen.style.getPropertyValue('--que-es-letra');
  if (letra) destino.style.setProperty('--que-es-letra', letra);
  else destino.style.removeProperty('--que-es-letra');
}

/**
 * Estira o encoge el espaciado entre las letras del título para que su texto
 * mida lo mismo que el bloque de texto de debajo. Va con JS y no con un valor
 * fijo porque los dos cambian de ancho con la pantalla, y no en la misma
 * proporción. Si el título no cabe en una línea, se queda con el de fábrica.
 */
function igualarAnchoTitulo(titulo: HTMLElement, referencia: HTMLElement): void {
  titulo.style.removeProperty('letter-spacing');
  const objetivo = referencia.getBoundingClientRect().width;
  const letras = titulo.textContent?.trim().length ?? 0;
  if (!objetivo || letras < 2) return;

  const texto = document.createRange();
  texto.selectNodeContents(titulo);
  let espaciado = parseFloat(getComputedStyle(titulo).letterSpacing) || 0;
  // Dos vueltas: la segunda corrige lo que redondea el navegador en la primera.
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    espaciado += (objetivo - texto.getBoundingClientRect().width) / letras;
    titulo.style.letterSpacing = `${espaciado}px`;
  }
  if (texto.getClientRects().length > 1) titulo.style.removeProperty('letter-spacing');
}

/**
 * Da a otros títulos el mismo espaciado que se calculó para «¿En qué
 * consiste…?», en proporción a su letra (`em`): «Invitación abierta» es más
 * grande y, en píxeles, quedaría más apretado. Sin espaciado calculado, o si
 * con él un título ya no cabe en una línea, se queda con el de fábrica.
 */
function copiarEspaciadoTitulo(origen: HTMLElement, destinos: readonly HTMLElement[]): void {
  const espaciado = parseFloat(origen.style.letterSpacing);
  const proporcion = espaciado / parseFloat(getComputedStyle(origen).fontSize);
  for (const destino of destinos) {
    destino.style.removeProperty('letter-spacing');
    if (Number.isNaN(proporcion)) continue;
    const lineas = () => { const r = document.createRange(); r.selectNodeContents(destino); return r.getClientRects().length; };
    const antes = lineas();
    destino.style.letterSpacing = `${proporcion}em`;
    if (lineas() > antes) destino.style.removeProperty('letter-spacing');
  }
}

@Component({
  selector: 'app-inicio',
  imports: [
    RouterLink, MatButtonModule, MatIconModule, MarcoMedio, Aparecer, Conteo, PanelLogos, CarruselAuspiciadores,
    PostulacionWorkshop,
  ],
  templateUrl: './inicio.html',
  styleUrl: './inicio.scss',
})
export class Inicio {
  protected readonly auth = inject(Autenticacion);
  protected readonly contenido = inject(Contenido);
  protected readonly auspiciadores = inject(Auspiciadores);

  /** La página principal exige su propio permiso (Tabla RBAC). */
  protected readonly editando = computed(
    () => this.auth.editando() && this.auth.puede('pagina-principal.modificar'),
  );

  protected readonly razones = [1, 2, 3];

  // El video es un componente: sin `read`, la consulta daría el componente y no su elemento.
  private readonly queEsVideo = viewChild<string, ElementRef<HTMLElement>>('queEsVideo', { read: ElementRef });
  private readonly queEsTexto = viewChild<ElementRef<HTMLElement>>('queEsTexto');
  /** «¿En qué consiste el workshop?»: tan ancho como su texto (`igualarAnchoTitulo`). */
  private readonly queEsTitulo = viewChild<ElementRef<HTMLElement>>('queEsTitulo');
  /** «Invitación abierta» y «¿Por qué participar?»: con el mismo espaciado (`copiarEspaciadoTitulo`). */
  private readonly otrosTitulos = viewChildren<ElementRef<HTMLElement>>('otroTitulo');
  /** El párrafo de «Invitación abierta»: lleva la misma letra que el de «¿En qué consiste…?». */
  private readonly invitacionTexto = viewChild<ElementRef<HTMLElement>>('invitacionTexto');
  /** Los párrafos de «¿Por qué participar?»: con la misma letra que el de «Invitación abierta». */
  private readonly razonesTexto = viewChildren<ElementRef<HTMLElement>>('razonTexto');

  constructor() {
    // El texto es fijo (inicio.html): se mide al pintar el bloque y con cada
    // cambio de tamaño del video, que sigue al ancho de la pantalla. También
    // cuando termina de cargar la fuente: con la de reserva, las líneas miden
    // otra cosa. El observador solo no basta, porque no avisa mientras la
    // pestaña no se pinta.
    afterRenderEffect((alLimpiar) => {
      const video = this.queEsVideo()?.nativeElement;
      const texto = this.queEsTexto()?.nativeElement;
      const invitacion = this.invitacionTexto()?.nativeElement;
      const titulo = this.queEsTitulo()?.nativeElement;
      const otros = this.otrosTitulos().map((ref) => ref.nativeElement);
      const razones = this.razonesTexto().map((ref) => ref.nativeElement);
      if (!video || !texto) return;

      const junto = window.matchMedia(TEXTO_JUNTO_AL_VIDEO);
      let vigente = true;
      const ajustar = () => {
        if (!vigente) return;
        this.ajustarLetraQueEs(video, texto, junto.matches);
        if (invitacion) copiarLetraQueEs(texto, invitacion);
        for (const razon of razones) copiarLetraQueEs(texto, razon);
        if (titulo) {
          igualarAnchoTitulo(titulo, texto);
          copiarEspaciadoTitulo(titulo, otros);
        }
      };
      ajustar();
      const observador = new ResizeObserver(ajustar);
      observador.observe(video);
      junto.addEventListener('change', ajustar);
      document.fonts.ready.then(ajustar);
      alLimpiar(() => {
        vigente = false;
        observador.disconnect();
        junto.removeEventListener('change', ajustar);
      });
    });
  }


  private ajustarLetraQueEs(video: HTMLElement, texto: HTMLElement, junto: boolean): void {
    texto.style.removeProperty('--que-es-letra');
    const alto = video.offsetHeight;
    if (!junto || !alto) return;

    const cabe = (letra: number) => {
      texto.style.setProperty('--que-es-letra', `${letra}px`);
      return texto.offsetHeight <= alto && texto.scrollWidth <= texto.clientWidth;
    };
    let { minima, maxima } = LETRA_QUE_ES;
    if (!cabe(minima)) return;
    // Ocho vueltas dejan los 16 px de margen en 1/16 de px: más fino de lo que se ve.
    for (let vuelta = 0; vuelta < 8; vuelta++) {
      const medio = (minima + maxima) / 2;
      if (cabe(medio)) minima = medio;
      else maxima = medio;
    }
    texto.style.setProperty('--que-es-letra', `${minima}px`);
  }

  /**
   * Cifras de «¡Años de historia!», de izquierda a derecha. El
   * valor se edita (`inicio.cifra.N.valor`); la etiqueta es fija, de aquí.
   */
  protected readonly cifras = [
    { numero: 1, etiqueta: 'Años de Trayectoria', duracion: 1200 },
    { numero: 2, etiqueta: 'Ediciones Realizadas', duracion: 1800 },
    { numero: 3, etiqueta: 'Expositores', duracion: 2400 },
  ];

  protected esIcono(valor: string): boolean {
    return valor.trim() !== '' && !/[\p{L}\p{N}]/u.test(valor);
  }

  /**
   * Edición en línea de un texto (solo visible en modo edición), al salir de
   * él. La plantilla lo pinta con `[textContent]` y no con `{{ }}`: así, al
   * guardarlo o descartarlo, se reemplaza todo lo que haya dentro, también lo
   * que el navegador agregó mientras se escribía. Con la interpolación solo
   * cambiaba su nodo de texto, y lo agregado se quedaba en pantalla.
   */
  protected editar(clave: string, evento: Event): void {
    if (!this.editando()) return;
    let valor = (evento.target as HTMLElement).innerText.replace(/ /g, ' ');
    // Un solo párrafo y sin espacios en los extremos: un salto de línea que se
    // cuele (un texto arrastrado) se vería como un espacio, y así se guarda.
    valor = valor.replace(/\s*[\r\n]+\s*/g, ' ').trim();
    // Lo que `limitar` no alcanza a frenar (lo que escribe un teclado de
    // composición, por ejemplo) se recorta aquí: la API lo rechazaría entero.
    const maximo = MAXIMOS_CONTENIDO[clave];
    if (maximo && largoDeTexto(valor) > maximo) valor = [...valor].slice(0, maximo).join('');
    if (valor === this.contenido.obtener(clave)) return;
    this.contenido.guardar(clave, valor);
  }

  /**
   * Un texto con máximo (`MAXIMOS_CONTENIDO`) no deja escribir más, como el
   * `maxlength` de un campo: de lo que se escribe o se pega de una vez entra
   * lo que quepa. Lo pegado, además, en texto plano y en una línea: el formato
   * que traía no se guarda, pero se veía hasta recargar.
   *
   * Y en ninguno Intro parte el texto: se enseña en un solo párrafo, y el
   * `<div>` o el `<br>` que ponía el navegador repetían lo escrito al salir del
   * campo y seguían en pantalla después de «Descartar».
   */
  protected limitar(clave: string, evento: Event): void {
    const entrada = evento as InputEvent;
    if (entrada.inputType === 'insertParagraph' || entrada.inputType === 'insertLineBreak') {
      entrada.preventDefault();
      return;
    }
    const maximo = MAXIMOS_CONTENIDO[clave];
    if (!maximo || !entrada.inputType?.startsWith('insert')) return;

    const elemento = entrada.target as HTMLElement;
    const pegado = entrada.inputType === 'insertFromPaste';
    const texto = (entrada.data ?? entrada.dataTransfer?.getData('text/plain') ?? '').replace(/\s*[\r\n]+\s*/g, ' ');
    // Lo seleccionado se reemplaza: deja sitio.
    const reemplazado = entrada.getTargetRanges().reduce((suma, estatico) => {
      const rango = document.createRange();
      rango.setStart(estatico.startContainer, estatico.startOffset);
      rango.setEnd(estatico.endContainer, estatico.endOffset);
      return suma + largoDeTexto(rango.toString());
    }, 0);
    const cabe = maximo - (largoDeTexto(elemento.innerText) - reemplazado);

    if (!pegado && largoDeTexto(texto) <= cabe) return;
    entrada.preventDefault();
    const recortado = [...texto].slice(0, Math.max(cabe, 0)).join('');
    if (recortado && (pegado || entrada.inputType === 'insertText')) {
      document.execCommand('insertText', false, recortado);
    }
  }
}
