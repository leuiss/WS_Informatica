import { Component, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar } from '@angular/material/snack-bar';
import { Workshops } from '../../core/servicios/workshops';
import {
  MAXIMO_ENTRADA_FECHA_HORA, deEntradaFechaHora, esEntradaFechaHoraValida,
} from '../../core/utilidades/fechas';
import { mensajeDeError } from '../../core/servicios/api';
import { MAXIMOS_EDICION, MINIMOS_EDICION, etiquetaEdicion } from '../../core/modelos';

/**
 * El campo da un valor completo con cada cifra del año: tras teclear solo «2»
 * ya vale «0002-…». Sin esto, se podía crear la edición en el año 2.
 */
function anioCompleto(control: AbstractControl<string>): ValidationErrors | null {
  return !control.value || esEntradaFechaHoraValida(control.value) ? null : { anio: true };
}

@Component({
  selector: 'app-admin-nuevo-workshop',
  imports: [ReactiveFormsModule, MatButtonModule, MatIconModule],
  templateUrl: './admin-nuevo-workshop.html',
  styleUrl: './admin-nuevo-workshop.scss',
})
export class AdminNuevoWorkshop {
  private readonly fb = inject(FormBuilder);
  private readonly workshops = inject(Workshops);
  private readonly router = inject(Router);
  private readonly aviso = inject(MatSnackBar);

  // Todos los campos empiezan vacíos: lo de la edición nueva se escribe, no se deduce de la anterior.
  protected readonly formulario = this.fb.nonNullable.group({
    titulo: ['', [
      Validators.required, Validators.minLength(MINIMOS_EDICION.titulo), Validators.maxLength(MAXIMOS_EDICION.titulo),
    ]],
    // El año que anuncia el menú no se pregunta: sale de esta fecha, leída en
    // la hora de Chile.
    fecha: ['', [Validators.required, anioCompleto]],
  });

  protected readonly maximoFecha = MAXIMO_ENTRADA_FECHA_HORA;
  protected readonly minimos = MINIMOS_EDICION;
  protected readonly maximos = MAXIMOS_EDICION;

  protected readonly creando = signal(false);

  protected async crear(): Promise<void> {
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }
    const valores = this.formulario.getRawValue();

    this.creando.set(true);
    try {
      const nueva = await this.workshops.crearInstancia({
        titulo: valores.titulo,
        fecha: deEntradaFechaHora(valores.fecha),
      });
      this.aviso.open(`${etiquetaEdicion(nueva)} creada en modo privado`, 'Cerrar', { duration: 3500 });
      this.router.navigate(['/admin/ediciones']);
    } catch (error) {
      // Lo más probable: otra edición ya usa ese nombre (el slug es único).
      this.aviso.open(mensajeDeError(error, 'No se pudo crear la instancia'), 'Cerrar', { duration: 6000 });
    } finally {
      this.creando.set(false);
    }
  }
}
