import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Postulacion } from './entidades/postulacion.entidad';
import { Workshop } from '../workshops/entidades/workshop.entidad';
import { PostulacionesController } from './postulaciones.controller';
import { PostulacionesService } from './postulaciones.service';

/**
 * Envío desde el formulario público y revisión desde `/admin/postulaciones`.
 * Quien postula no necesita cuenta: si se acepta, el administrador le da de
 * alta desde `/admin/usuarios`. Las ediciones, para saber si una tiene las
 * postulaciones abiertas.
 */
@Module({
  imports: [TypeOrmModule.forFeature([Postulacion, Workshop])],
  controllers: [PostulacionesController],
  providers: [PostulacionesService],
})
export class PostulacionesModule {}
