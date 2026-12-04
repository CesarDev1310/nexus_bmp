// Genera `openapi.json`; con `--check` falla si el contrato versionado quedó desactualizado.
import 'reflect-metadata';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from '../src/app.module';
import { documentoOpenApi, PREFIJO_API } from '../src/configurar-app';

async function generar(): Promise<void> {
  // No se abre ninguna conexión: el valor solo satisface la carga de configuración.
  process.env.DB_APP_PASSWORD ??= 'sin-conexion';
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: false });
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
