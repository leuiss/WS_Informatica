import {
  Component, ElementRef, Injector, LOCALE_ID, afterNextRender, inject, signal, viewChild,
} from '@angular/core';
import {
  AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators,
} from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectModule } from '@angular/material/select';
import { Workshops } from '../../core/servicios/workshops';
import { mensajeDeError } from '../../core/servicios/api';
import {
  EDAD_INSCRIPCION_TALLER, ETIQUETAS_OCUPACION, GENEROS_INSCRIPCION, GeneroInscripcion, MAXIMOS_INSCRIPCION,
  MINIMOS_INSCRIPCION, OCUPACIONES_INSCRIPCION, OPCIONES_REQUISITOS, OcupacionInscripcion,
} from '../../core/modelos';
import { CIFRAS_EDAD, dejarSoloCifras, validadoresEdad } from '../../core/utilidades/edad';
import { LARGO_FONO, MAXIMO_CORREO, PATRON_CORREO } from '../../core/utilidades/contacto';
import { fechaDeBoleto } from '../workshop/inscripcion-workshop';
import { Captcha, MENSAJE_FALTA_CAPTCHA } from '../../compartido/captcha/captcha';

/** Lo que recibe la ventana: el taller en el que se inscribe, cómo se llama, cuándo y dónde. */
export interface DatosInscripcionTaller {
  tallerId: number;
  titulo: string;
  /** En ISO 8601, o `null` mientras esté «Por definir». */
  fecha: string | null;
  /** `null` mientras esté «Por definir». */
  lugar: string | null;
}

/** Id del título, para que la ventana se anuncie con él. */
export const TITULO_INSCRIPCION_TALLER = 'titulo-inscripcion-taller';

/**
 * Mínimo de caracteres sin contar los espacios de los extremos: el servidor
 * los quita antes de medir, y «  A  » no llega a nombre.
 */
function largoMinimo(minimo: number) {
  return (control: AbstractControl<string>): ValidationErrors | null =>
    control.value.trim().length < minimo ? { corto: true } : null;
}

/** El WhatsApp es opcional; escrito, con los caracteres de un teléfono (`LARGO_FONO`). */
function fonoOpcional(control: AbstractControl<string>): ValidationErrors | null {
  const valor = control.value.trim();
  return valor && valor.length < LARGO_FONO.minimo ? { corto: true } : null;
}

/**
 * Formulario de inscripción a un taller, en una ventana que abre «Inscribirse»
 * en el panel de cupos de su página. Es el de una edición
 * (`paginas/workshop/inscripcion-workshop`), con su boleto y su misma hoja de
 * estilos, más el correo y un WhatsApp opcional, y sin la nota del sorteo.
 * Lo guarda en `talleres_inscrip` (`POST /api/talleres/:id/inscripcion`), y
 * entonces la misma ventana pasa a ser el aviso de que la inscripción se hizo.
 */
@Component({
  selector: 'app-inscripcion-taller',
  imports: [ReactiveFormsModule, MatDialogModule, MatButtonModule, MatIconModule, MatSelectModule, Captcha],
  templateUrl: './inscripcion-taller.html',
  // La del formulario de una edición, para que se vean iguales, y lo poco propio de este.
  styleUrls: ['../workshop/inscripcion-workshop.scss', './inscripcion-taller.scss'],
})
export class InscripcionTallerDialogo {
  protected readonly datos = inject<DatosInscripcionTaller>(MAT_DIALOG_DATA);
  private readonly fb = inject(FormBuilder);
  private readonly workshops = inject(Workshops);
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  /** La fecha del boleto; sin ella, el boleto dice que está por definir. */
  protected readonly boleto = this.datos.fecha ? fechaDeBoleto(this.datos.fecha, inject(LOCALE_ID)) : null;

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

  protected readonly tituloId = TITULO_INSCRIPCION_TALLER;
  protected readonly generos = GENEROS_INSCRIPCION;
  protected readonly maximos = MAXIMOS_INSCRIPCION;
  protected readonly cifrasEdad = CIFRAS_EDAD;
  protected readonly largoFono = LARGO_FONO;
  protected readonly maximoCorreo = MAXIMO_CORREO;
  protected readonly ocupaciones = OCUPACIONES_INSCRIPCION;
  protected readonly etiquetasOcupacion = ETIQUETAS_OCUPACION;
  protected readonly opcionesRequisitos = OPCIONES_REQUISITOS;

  protected readonly formulario = this.fb.nonNullable.group({
    nombre: ['', [
      largoMinimo(MINIMOS_INSCRIPCION.nombreApellido),
      Validators.maxLength(MAXIMOS_INSCRIPCION.nombreApellido),
    ]],
    genero: ['' as GeneroInscripcion | '', Validators.required],
    edad: ['', validadoresEdad(EDAD_INSCRIPCION_TALLER)],
    correo: ['', [Validators.required, Validators.pattern(`^${PATRON_CORREO}$`), Validators.maxLength(MAXIMO_CORREO)]],
    fono: ['', [fonoOpcional, Validators.maxLength(LARGO_FONO.maximo)]],
    ocupacion: ['' as OcupacionInscripcion | '', Validators.required],
    cumpleRequisitos: [null as boolean | null, Validators.required],
  });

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

    const { nombre, genero, edad, correo, fono, ocupacion, cumpleRequisitos } = this.formulario.getRawValue();
    this.enviando.set(true);
    try {
      await this.workshops.inscribirEnTaller(this.datos.tallerId, {
        nombreApellido: nombre.trim(),
        // Los validadores ya descartaron el vacío.
        genero: genero as GeneroInscripcion,
        edad: Number(edad),
        ocupacion: ocupacion as OcupacionInscripcion,
        correo: correo.trim(),
        fono: fono.trim() || null,
        cumpleRequisitos: cumpleRequisitos as boolean,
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
