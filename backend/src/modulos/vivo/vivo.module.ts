import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Exposicion } from '../expositores/entidades/exposicion.entidad';
import { Pregunta } from './entidades/pregunta.entidad';
import { Estrella } from './entidades/estrella.entidad';
import { VivoService } from './vivo.service';
import { VivoController } from './vivo.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Exposicion, Pregunta, Estrella])],
  controllers: [VivoController],
  providers: [VivoService],
})
export class VivoModule {}
