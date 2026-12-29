import { Component, inject, signal, viewChild } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Postulaciones } from '../../core/servicios/postulaciones';
import { mensajeDeError } from '../../core/servicios/api';
import { MAXIMOS_POSTULACION, MINIMOS_POSTULACION, ModalidadPostulacion } from '../../core/modelos';
import { PATRON_CORREO, minimoRecortado } from '../../core/utilidades/contacto';
import { Encabezado2 } from '../../compartido/encabezado-2/encabezado-2';
import { Captcha, MENSAJE_FALTA_CAPTCHA } from '../../compartido/captcha/captcha';

/** Obligatorio y entre sus límites: lo de la API, que si no lo rechazaría en inglés. */
const texto = (minimo: number, maximo: number) => [
  Validators.required,
  (control: AbstractControl<string>): ValidationErrors | null =>
    control.value.trim().length < minimo ? { minlength: true } : null,
  Validators.maxLength(maximo),
];

@Component({
  selector: 'app-postulacion',
  imports: [ReactiveFormsModule, RouterLink, MatButtonModule, MatIconModule, Encabezado2, Captcha],
  templateUrl: './postulacion.html',
  styleUrl: './postulacion.scss',
})
export class PostulacionPagina {
  private readonly fb = inject(FormBuilder);
  private readonly postulaciones = inject(Postulaciones);
  private readonly aviso = inject(MatSnackBar);

  protected readonly enviado = signal(false);
  protected readonly enviando = signal(false);
  private readonly captcha = viewChild(Captcha);

  /**
   * Cada postulación es para una edición concreta (`postulaciones.fk_workshop`):
   * la última (`ordenVisual`), a la que lleva el botón «Postular» del final del
   * inicio, aunque sea privada.
   */
  protected readonly edicion = this.postulaciones.convocatoria;

  /**
   * Con las postulaciones cerradas no se ofrece el formulario: «Postular» ya
   * no lleva aquí, pero la dirección se puede escribir o guardar.
   */
  protected readonly abiertas = this.postulaciones.convocatoriaAbiertaGuardada;

  constructor() {
    void this.postulaciones.cargarConvocatoria();
  }

  protected readonly minimos = MINIMOS_POSTULACION;
  protected readonly maximos = MAXIMOS_POSTULACION;

  protected readonly formulario = this.fb.nonNullable.group({
    nombreApellido: ['', texto(MINIMOS_POSTULACION.nombreApellido, MAXIMOS_POSTULACION.nombreApellido)],
    correo: ['', [
      Validators.required, Validators.pattern(PATRON_CORREO), Validators.maxLength(MAXIMOS_POSTULACION.correo),
    ]],
    // Opcional: el mínimo solo vale si se escribe, y sin contar los espacios
    // de los extremos, que no se envían.
    fono: ['', [minimoRecortado(MINIMOS_POSTULACION.fono), Validators.maxLength(MAXIMOS_POSTULACION.fono)]],
    organizacion: ['', texto(MINIMOS_POSTULACION.organizacion, MAXIMOS_POSTULACION.organizacion)],
    modalidad: ['exposicion' as ModalidadPostulacion, Validators.required],
    titulo: ['', texto(MINIMOS_POSTULACION.titulo, MAXIMOS_POSTULACION.titulo)],
    resumen: ['', texto(MINIMOS_POSTULACION.resumen, MAXIMOS_POSTULACION.resumen)],
    requisitos: ['', Validators.maxLength(MAXIMOS_POSTULACION.requisitos)],
  });

  protected async enviar(): Promise<void> {
    const edicion = this.edicion();
    if (this.formulario.invalid || !edicion) {
      this.formulario.markAllAsTouched();
      return;
    }

    const captcha = this.captcha()?.token();
    if (!captcha) {
      this.aviso.open(MENSAJE_FALTA_CAPTCHA, 'Cerrar', { duration: 6000 });
      return;
    }

    const valores = this.formulario.getRawValue();
    this.enviando.set(true);
    try {
      await this.postulaciones.enviar({
        ...valores,
        nombreApellido: valores.nombreApellido.trim(),
        correo: valores.correo.trim().toLowerCase(),
        organizacion: valores.organizacion.trim(),
        titulo: valores.titulo.trim(),
        resumen: valores.resumen.trim(),
        // Los opcionales vacíos viajan como nulos: el backend los rechaza por
        // longitud mínima si van como cadena vacía.
        fono: valores.fono.trim() || null,
        requisitos: valores.modalidad === 'taller' ? valores.requisitos.trim() || null : null,
        fkWorkshop: edicion.id,
      }, captcha);
      this.formulario.reset({ modalidad: 'exposicion' });
      this.enviado.set(true);
    } catch (error) {
      this.aviso.open(mensajeDeError(error, 'No se pudo enviar la postulación'), 'Cerrar', {
        duration: 6000,
      });
      this.captcha()?.reiniciar();
    } finally {
      this.enviando.set(false);
    }
  }
}
