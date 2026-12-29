import { Module } from '@nestjs/common';
import { MediosController } from './medios.controller';
import { MediosService } from './medios.service';

@Module({
  controllers: [MediosController],
  providers: [MediosService],
})
export class MediosModule {}
