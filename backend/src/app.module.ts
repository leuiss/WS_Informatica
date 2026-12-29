import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';

import { configuracion } from './config/configuracion';
import { validarEntorno } from './config/validacion-entorno';
import { BaseDatosModule } from './database/base-datos.module';
import { LIMITES_PETICIONES, MENSAJE_DEMASIADAS_PETICIONES } from './common/limites-peticiones';

import { AuthModule } from './modulos/auth/auth.module';
import { CaptchaModule } from './modulos/captcha/captcha.module';
import { UsuariosModule } from './modulos/usuarios/usuarios.module';
import { WorkshopsModule } from './modulos/workshops/workshops.module';
import { ExpositoresModule } from './modulos/expositores/expositores.module';
import { TalleresModule } from './modulos/talleres/talleres.module';
import { CronogramaModule } from './modulos/cronograma/cronograma.module';
import { ArchivosModule } from './modulos/archivos/archivos.module';
import { MediosModule } from './modulos/medios/medios.module';
import { RepositorioModule } from './modulos/repositorio/repositorio.module';
import { EstadisticasModule } from './modulos/estadisticas/estadisticas.module';
import { ContenidoModule } from './modulos/contenido/contenido.module';
import { PostulacionesModule } from './modulos/postulaciones/postulaciones.module';
import { VivoModule } from './modulos/vivo/vivo.module';
import { OrganizacionModule } from './modulos/organizacion/organizacion.module';

import { GuardJwt } from './common/guards/guard-jwt';
import { GuardRoles } from './common/guards/guard-roles';
import { AppController } from './app.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuracion],
      validate: validarEntorno,
      // Las variables las pone Docker Compose: no hay archivos .env que leer.
      ignoreEnvFile: true,
    }),
    BaseDatosModule,
    ThrottlerModule.forRoot({
      throttlers: [LIMITES_PETICIONES.inscripcion],
      errorMessage: MENSAJE_DEMASIADAS_PETICIONES,
    }),
    CaptchaModule,

    AuthModule,
    UsuariosModule,
    WorkshopsModule,
    ExpositoresModule,
    TalleresModule,
    CronogramaModule,
    ArchivosModule,
    MediosModule,
    RepositorioModule,
    EstadisticasModule,
    ContenidoModule,
    PostulacionesModule,
    VivoModule,
    OrganizacionModule,
  ],
  controllers: [AppController],
  providers: [
    // Orden importante: primero se valida el token, luego el rol.
    { provide: APP_GUARD, useClass: GuardJwt },
    { provide: APP_GUARD, useClass: GuardRoles },
  ],
})
export class AppModule {}
