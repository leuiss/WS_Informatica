import { Controller, Get } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { Publico } from './common/decoradores/publico.decorador';

@ApiTags('Estado')
@Controller()
export class AppController {
  @Publico()
  @Get('salud')
  @ApiOperation({ summary: 'Comprobación de vida del servicio' })
  salud() {
    return {
      servicio: 'workshop-backend',
      estado: 'ok',
      version: '1.0.0',
      marcaTiempo: new Date().toISOString(),
    };
  }
}
