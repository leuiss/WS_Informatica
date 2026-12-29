import { CanActivate, Type, UseGuards, applyDecorators } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { GuardLimite } from '../guards/guard-limite';
import { GuardCaptcha } from '../guards/guard-captcha';
import { LimitePeticiones } from '../limites-peticiones';

export const LimitarPeticiones = (limite: LimitePeticiones, ...guardas: Type<CanActivate>[]) =>
  applyDecorators(Throttle({ default: limite }), UseGuards(GuardLimite, ...guardas));

export const FormularioPublico = (limite: LimitePeticiones) => LimitarPeticiones(limite, GuardCaptcha);
