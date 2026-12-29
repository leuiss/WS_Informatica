import { BadRequestException, CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Request } from 'express';
import { CABECERA_CAPTCHA, Captcha } from '../../modulos/captcha/captcha.service';

@Injectable()
export class GuardCaptcha implements CanActivate {
  constructor(private readonly captcha: Captcha) {}

  async canActivate(contexto: ExecutionContext): Promise<boolean> {
    const peticion = contexto.switchToHttp().getRequest<Request>();
    if (await this.captcha.verificar(peticion.header(CABECERA_CAPTCHA), peticion.ip)) return true;
    throw new BadRequestException(
      'No pudimos comprobar que no eres un robot. Completa la verificación y vuelve a enviar el formulario.',
    );
  }
}
