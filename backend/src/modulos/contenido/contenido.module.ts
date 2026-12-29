import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Contenido } from './entidades/contenido.entidad';
import { ContenidoService } from './contenido.service';
import { ContenidoController } from './contenido.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Contenido])],
  controllers: [ContenidoController],
  providers: [ContenidoService],
  exports: [ContenidoService],
})
export class ContenidoModule {}
