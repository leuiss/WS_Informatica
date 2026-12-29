import { Global, Module } from '@nestjs/common';
import { Captcha } from './captcha.service';

@Global()
@Module({
  providers: [Captcha],
  exports: [Captcha],
})
export class CaptchaModule {}
