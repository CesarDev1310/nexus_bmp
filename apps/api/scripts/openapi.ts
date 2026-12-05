// Genera `openapi.json`; con `--check` falla si el contrato versionado quedó desactualizado.
import 'reflect-metadata';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '../src/app.module';
import { documentoOpenApi, PREFIJO_API } from '../src/configurar-app';

async function generar(): Promise<void> {
  // No se usa ninguna conexión: los valores solo satisfacen la carga de configuración.
  for (const secreto of ['DB_APP_PASSWORD', 'S3_ACCESS_KEY', 'S3_SECRET_KEY', 'METRICS_TOKEN']) {
    process.env[secreto] ??= 'sin-conexion';
  }
  process.env.APP_ENCRYPTION_KEY ??= '0'.repeat(64);
  // Sin entorno de producción real no se intenta crear el contenedor de archivos.
  process.env.S3_ENDPOINT ??= 'http://127.0.0.1:1';
  process.env.TAREAS_ACTIVAS = '0';
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error'],
    abortOnError: false,
  });
  app.setGlobalPrefix(PREFIJO_API);
  const contrato = `${JSON.stringify(documentoOpenApi(app), null, 2)}\n`;
  await app.close();

  const ruta = resolve(__dirname, '../openapi.json');
  if (!process.argv.includes('--check')) {
    writeFileSync(ruta, contrato);
    return;
  }
  if (readFileSync(ruta, 'utf8').replace(/\r\n/g, '\n') !== contrato) {
    console.error('openapi.json desactualizado: ejecute `npm run openapi -w apps/api`.');
    process.exitCode = 1;
  }
}

void generar();
