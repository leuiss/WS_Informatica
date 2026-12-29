import { Provider } from '@angular/core';

export function proveedoresSesionLocal(): Provider[] {
  throw new Error('El modo local no existe en la compilación de producción');
}
