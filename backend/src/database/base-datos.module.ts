import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres' as const,
        host: config.get<string>('baseDatos.host'),
        port: config.get<number>('baseDatos.puerto'),
        username: config.get<string>('baseDatos.usuario'),
        password: config.get<string>('baseDatos.clave'),
        database: config.get<string>('baseDatos.nombre'),
        autoLoadEntities: true,
        // El esquema lo definen las migraciones, no las entidades: con
        // `synchronize` TypeORM podía borrar una columna renombrada, y sus
        // datos con ella, sin dejar rastro de qué cambió.
        synchronize: false,
        // Las pendientes se aplican al arrancar, en desarrollo y en producción.
        // Solo `.js`: la aplicación corre compilada y `dist` contiene también
        // los `.d.ts`, que TypeORM intentaría cargar como migraciones.
        migrations: [__dirname + '/migrations/*.js'],
        migrationsRun: true,
        logging: config.get<boolean>('baseDatos.registro') ?? false,
        retryAttempts: 10,
        retryDelay: 3000,
      }),
    }),
  ],
})
export class BaseDatosModule {}
