import { AbstractControl, ValidatorFn, Validators } from '@angular/forms';

export const CIFRAS_EDAD = 2;

export function validadoresEdad(edades: { minima: number; maxima: number }): ValidatorFn[] {
  return [
    Validators.required,
    Validators.pattern(new RegExp(`^\\d{1,${CIFRAS_EDAD}}$`)),
    Validators.min(edades.minima),
    Validators.max(edades.maxima),
  ];
}

export function dejarSoloCifras(control: AbstractControl<string>, campo: HTMLInputElement): void {
  const cifras = campo.value.replace(/\D/g, '').slice(0, CIFRAS_EDAD);
  if (cifras !== campo.value) campo.value = cifras;
  if (cifras !== control.value) control.setValue(cifras);
}
