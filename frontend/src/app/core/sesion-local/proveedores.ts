import { Provider } from '@angular/core';
import { Auth0ClientService, AuthService } from '@auth0/auth0-angular';
import { SesionLocal } from './sesion-local';

export function proveedoresSesionLocal(): Provider[] {
  return [
    SesionLocal,
    { provide: AuthService, useExisting: SesionLocal },
    { provide: Auth0ClientService, useExisting: SesionLocal },
  ];
}
