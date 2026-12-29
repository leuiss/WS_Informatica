import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Taller } from './entidades/taller.entidad';
import { InscripcionTaller } from './entidades/inscripcion-taller.entidad';
import { Usuario } from '../usuarios/entidades/usuario.entidad';
import { TalleresService } from './talleres.service';
import { TalleresController } from './talleres.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Taller, InscripcionTaller, Usuario])],
  controllers: [TalleresController],
  providers: [TalleresService],
  exports: [TalleresService],
})
export class TalleresModule {}
