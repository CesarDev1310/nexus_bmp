import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import type { NextFunction, Response } from 'express';
import helmet from 'helmet';
import { ErrorDto } from './http/filtro-errores';
import { CABECERA_CSRF } from './http/proteccion.guard';
import { CONFIGURACION, type Configuracion } from './shared/configuracion';
import type { Peticion } from './shared/peticion';

export const PREFIJO_API = 'api/v1';

export function documentoOpenApi(app: NestExpressApplication): OpenAPIObject {
  const opciones = new DocumentBuilder()
    .setTitle('NEXUS Business Management Platform')
    .setVersion('1')
    .addCookieAuth('nx_acceso')
    .addBearerAuth({ type: 'http', scheme: 'bearer' }, 'credencial')
    .addGlobalParameters({
      name: CABECERA_CSRF,
      in: 'header',
      required: false,
      description: 'Obligatoria con valor 1 en POST, PUT, PATCH y DELETE.',
    })
    .addGlobalResponse({ status: 'default', description: 'Error', type: ErrorDto })
    .build();
  return SwaggerModule.createDocument(app, opciones, { extraModels: [ErrorDto] });
}

/** Configuración común a producción y pruebas. */
export function configurarApp(app: NestExpressApplication): void {
  const configuracion = app.get<Configuracion>(CONFIGURACION);

  app.set('trust proxy', configuracion.proxiesConfiables);
  app.setGlobalPrefix(PREFIJO_API);

  // El id de correlación lo genera el servidor; no se confía en el del cliente.
  app.use((peticion: Peticion, respuesta: Response, siguiente: NextFunction) => {
    peticion.correlacionId = randomUUID();
    respuesta.setHeader('X-Correlation-Id', peticion.correlacionId);
    respuesta.setHeader('Cache-Control', 'no-store');
    siguiente();
  });
  app.use(helmet());
  app.use(cookieParser());
  app.enableShutdownHooks();

  if (configuracion.entorno !== 'production') {
    SwaggerModule.setup(`${PREFIJO_API}/docs`, app, () => documentoOpenApi(app), {
      ui: false,
      raw: ['json'],
      jsonDocumentUrl: `${PREFIJO_API}/openapi.json`,
    });
  }
}
