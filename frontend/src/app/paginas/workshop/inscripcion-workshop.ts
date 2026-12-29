import {
  Component, ElementRef, Injector, LOCALE_ID, afterNextRender, inject, signal, viewChild,
} from '@angular/core';
import { formatoEnChile } from '../../core/utilidades/fechas';
import {
  AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators,
} from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { Inscripciones } from '../../core/servicios/inscripciones';
import { mensajeDeError } from '../../core/servicios/api';
import { Captcha, MENSAJE_FALTA_CAPTCHA } from '../../compartido/captcha/captcha';
import {
  EDAD_INSCRIPCION, ETIQUETAS_OCUPACION, GENEROS_INSCRIPCION, GeneroInscripcion, MAXIMOS_INSCRIPCION,
  MINIMOS_INSCRIPCION, OCUPACIONES_INSCRIPCION, OcupacionInscripcion,
} from '../../core/modelos';
import { CIFRAS_EDAD, dejarSoloCifras, validadoresEdad } from '../../core/utilidades/edad';

/** Lo que recibe la ventana: la edición a la que se inscribe, cómo se llama, cuándo y dónde. */
export interface DatosInscripcionWorkshop {
  workshopId: number;
  /** «Workshop Primavera 2026». */
  edicion: string;
  /** En ISO 8601, como la da la API. */
  fecha: string;
  lugar: string;
}

/** Id del título, para que la ventana se anuncie con él. */
export const TITULO_INSCRIPCION_WORKSHOP = 'titulo-inscripcion';

/**
 * La fecha del boleto, en la misma hora que la de la cabecera de la edición.
 * El mes abreviado llega como «nov.»: sin el punto, que en el boleto sobra.
 * La usa también el formulario de un taller.
 */
export function fechaDeBoleto(fecha: string, locale: string) {
  return {
    dia: formatoEnChile(fecha, 'd', locale),
    mes: formatoEnChile(fecha, 'MMM', locale).replace('.', ''),
    anio: formatoEnChile(fecha, 'y', locale),
    hora: formatoEnChile(fecha, 'HH:mm', locale),
  };
}

/**
 * Mínimo de caracteres sin contar los espacios de los extremos: el servidor
 * los quita antes de medir, y «  A  » no llega a nombre.
 */
function largoMinimo(minimo: number) {
  return (control: AbstractControl<string>): ValidationErrors | null =>
    control.value.trim().length < minimo ? { corto: true } : null;
}

/**
 * Formulario de inscripción a una edición, en una ventana que abre el botón
 * «Inscribirse» de su cabecera: a la izquierda, un boleto verde con la fecha y
 * el lugar; a la derecha, los campos. Lo guarda en
 * `inscripciones` (`POST /api/workshops/:id/inscripcion`), y entonces la misma
 * ventana pasa a ser el aviso de que la inscripción se hizo.
 */
@Component({
  selector: 'app-inscripcion-workshop',
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatIconModule, MatSelectModule, Captcha],
  templateUrl: './inscripcion-workshop.html',
  styleUrl: './inscripcion-workshop.scss',
})
export class InscripcionWorkshopDialogo {
  protected readonly datos = inject<DatosInscripcionWorkshop>(MAT_DIALOG_DATA);
  private readonly fb = inject(FormBuilder);
  private readonly inscripciones = inject(Inscripciones);
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  protected readonly boleto = fechaDeBoleto(this.datos.fecha, inject(LOCALE_ID));

  /** Ya se guardó: en vez del formulario, el aviso. */
  protected readonly inscrito = signal(false);
  /** El aviso mide la mitad de lo que medía el formulario, sea cual sea la pantalla. */
  protected readonly altoAviso = signal<number | null>(null);
  private readonly aviso = viewChild<ElementRef<HTMLElement>>('aviso');
  private readonly captcha = viewChild(Captcha);

  protected readonly enviando = signal(false);
  /** Se intentó enviar con campos sin completar: desde entonces se dice cuáles. */
  protected readonly intentado = signal(false);
  /** Lo que respondió el servidor si no pudo guardarla. */
  protected readonly error = signal<string | null>(null);

  protected readonly tituloId = TITULO_INSCRIPCION_WORKSHOP;
  protected readonly generos = GENEROS_INSCRIPCION;
  protected readonly maximos = MAXIMOS_INSCRIPCION;

  protected readonly formulario = this.fb.nonNullable.group({
    nombre: ['', [
      largoMinimo(MINIMOS_INSCRIPCION.nombreApellido),
      Validators.maxLength(MAXIMOS_INSCRIPCION.nombreApellido),
    ]],
    genero: ['' as GeneroInscripcion | '', Validators.required],
    edad: ['', validadoresEdad(EDAD_INSCRIPCION)],
    ocupacion: ['' as OcupacionInscripcion | '', Validators.required],
  });

  protected readonly cifrasEdad = CIFRAS_EDAD;
  protected readonly ocupaciones = OCUPACIONES_INSCRIPCION;
  protected readonly etiquetasOcupacion = ETIQUETAS_OCUPACION;

  protected alEscribirEdad(campo: HTMLInputElement): void {
    dejarSoloCifras(this.formulario.controls.edad, campo);
  }

  /**
   * Guarda la inscripción y, si el servidor la acepta, enseña el aviso. El
   * foco estaba en «Enviar», que desaparece con el formulario: pasa al aviso,
   * para que no caiga fuera de la ventana y un lector de pantalla lo lea.
   */
  protected async enviar(): Promise<void> {
    if (this.enviando()) return;
    this.error.set(null);
    if (this.formulario.invalid) {
      this.intentado.set(true);
      this.formulario.markAllAsTouched();
      return;
    }

    const captcha = this.captcha()?.token();
    if (!captcha) {
      this.error.set(MENSAJE_FALTA_CAPTCHA);
      return;
    }

    const { nombre, genero, edad, ocupacion } = this.formulario.getRawValue();
    this.enviando.set(true);
    try {
      await this.inscripciones.enviar(this.datos.workshopId, {
        nombreApellido: nombre.trim(),
        // Los validadores ya descartaron el vacío.
        genero: genero as GeneroInscripcion,
        edad: Number(edad),
        ocupacion: ocupacion as OcupacionInscripcion,
      }, captcha);
    } catch (error) {
      this.error.set(mensajeDeError(error, 'No se pudo enviar la inscripción. Inténtalo de nuevo.'));
      this.captcha()?.reiniciar();
      return;
    } finally {
      this.enviando.set(false);
    }

    this.altoAviso.set(this.anfitrion.nativeElement.offsetHeight / 2);
    this.inscrito.set(true);
    afterNextRender(() => this.aviso()?.nativeElement.focus(), { injector: this.injector });
  }
}
