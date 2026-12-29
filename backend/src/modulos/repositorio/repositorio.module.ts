import { Module } from '@nestjs/common';
import { ArchivosModule } from '../archivos/archivos.module';
import { RepositorioService } from './repositorio.service';
import { RepositorioController } from './repositorio.controller';

@Module({
  imports: [ArchivosModule],
  controllers: [RepositorioController],
  providers: [RepositorioService],
})
export class RepositorioModule {}
