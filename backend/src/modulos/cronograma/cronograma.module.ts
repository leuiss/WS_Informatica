import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EventoCronograma } from './entidades/evento-cronograma.entidad';
import { CronogramaService } from './cronograma.service';
import { CronogramaController } from './cronograma.controller';

@Module({
  imports: [TypeOrmModule.forFeature([EventoCronograma])],
  controllers: [CronogramaController],
  providers: [CronogramaService],
  exports: [CronogramaService],
})
export class CronogramaModule {}
