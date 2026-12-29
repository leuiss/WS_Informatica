import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Workshop } from './entidades/workshop.entidad';
import { InscripcionWorkshop } from './entidades/inscripcion-workshop.entidad';
import { WorkshopsService } from './workshops.service';
import { WorkshopsController } from './workshops.controller';

@Module({
  // Con `autoLoadEntities`, una entidad que no se registra aquí no existe para
  // la API, y la relación de `Workshop` con ella fallaría al arrancar.
  imports: [TypeOrmModule.forFeature([Workshop, InscripcionWorkshop])],
  controllers: [WorkshopsController],
  providers: [WorkshopsService],
  exports: [WorkshopsService],
})
export class WorkshopsModule {}
