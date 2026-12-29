import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Equipo } from './entidades/equipo.entidad';
import { Tarea } from './entidades/tarea.entidad';
import { Hito } from './entidades/hito.entidad';
import { Mensaje } from './entidades/mensaje.entidad';
import { ArchivoEquipo } from './entidades/archivo-equipo.entidad';
import { Usuario } from '../usuarios/entidades/usuario.entidad';
import { Workshop } from '../workshops/entidades/workshop.entidad';
import { OrganizacionService } from './organizacion.service';
import { OrganizacionController } from './organizacion.controller';
import { ConversacionesService } from './conversaciones.service';
import { ConversacionesController } from './conversaciones.controller';
import { ArchivosEquipoService } from './archivos-equipo.service';
import { ArchivosEquipoController } from './archivos-equipo.controller';

@Module({
  imports: [TypeOrmModule.forFeature([Equipo, Tarea, Hito, Mensaje, ArchivoEquipo, Usuario, Workshop])],
  controllers: [OrganizacionController, ConversacionesController, ArchivosEquipoController],
  providers: [OrganizacionService, ConversacionesService, ArchivosEquipoService],
})
export class OrganizacionModule {}
