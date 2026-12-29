import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Exposicion } from './entidades/exposicion.entidad';
import { Usuario } from '../usuarios/entidades/usuario.entidad';
import { ExpositoresService } from './expositores.service';
import { ExpositoresController } from './expositores.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Exposicion, Usuario])],
  controllers: [ExpositoresController],
  providers: [ExpositoresService],
  exports: [ExpositoresService],
})
export class ExpositoresModule {}
