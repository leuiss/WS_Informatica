import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { UsuarioAutenticado } from '../decoradores/usuario-actual.decorador';

@Injectable()
export class GuardLimite extends ThrottlerGuard {
  protected async getTracker(peticion: Record<string, any>): Promise<string> {
    const usuario = peticion.usuario as UsuarioAutenticado | undefined;
    return usuario ? `usuario:${usuario.id}` : `ip:${peticion.ip}`;
  }
}
