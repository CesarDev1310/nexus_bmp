import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configurarApp } from './configurar-app';
import { CONFIGURACION, type Configuracion } from './shared/configuracion';
import { cargarArchivoEnv } from './shared/entorno';
import { RegistroNest } from './shared/registro';

async function arrancar(): Promise<void> {
  cargarArchivoEnv();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: new RegistroNest(),
    // HU-071 CA2: la firma del webhook se calcula sobre los bytes exactos que llegan.
    rawBody: true,
  });
  configurarApp(app);
  const { puerto, entorno } = app.get<Configuracion>(CONFIGURACION);
  // En desarrollo solo escucha en local; en contenedor, detrás del proxy TLS.
  await app.listen(puerto, entorno === 'production' ? '0.0.0.0' : '127.0.0.1');
}

void arrancar();
