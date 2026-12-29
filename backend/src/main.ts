import { NestFactory } from '@nestjs/core';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { configurarAplicacion } from './configurar-aplicacion';

async function arrancar(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get(ConfigService);

  configurarAplicacion(app);

  app.enableCors({
    origin: config.getOrThrow<string>('corsOrigen').split(','),
    credentials: true,
  });

  const conDocumentacion = process.env.NODE_ENV !== 'production';

  // Documentación interactiva en /api/docs
  if (conDocumentacion) {
    const documento = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('Workshop de Informática · UACh')
        .setDescription('API de la plataforma web permanente del Workshop de Informática')
        .setVersion('1.0.0')
        .addBearerAuth()
        .build(),
    );
    SwaggerModule.setup('api/docs', app, documento);
  }

  const puerto = config.getOrThrow<number>('puerto');
  await app.listen(puerto, '0.0.0.0');

  Logger.log(`API escuchando en el puerto ${puerto}, bajo /api`, 'Arranque');
  if (conDocumentacion) Logger.log(`Documentación en http://localhost:${puerto}/api/docs`, 'Arranque');
}

void arrancar();
