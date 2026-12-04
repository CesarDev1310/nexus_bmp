import { SecretsProvider } from './secretos';

export type Entorno = 'development' | 'test' | 'production';

export interface Configuracion {
  entorno: Entorno;
  puerto: number;
  origenesPermitidos: string[];
  proxiesConfiables: number;
  db: { host: string; port: number; database: string; user: string; password: string };
}

export const CONFIGURACION = Symbol('CONFIGURACION');

function entero(valor: string | undefined, porDefecto: number): number {
  if (valor === undefined || valor === '') return porDefecto;
  const numero = Number(valor);
  if (!Number.isInteger(numero) || numero < 0) throw new Error(`Número inválido: ${valor}`);
  return numero;
}

export function cargarConfiguracion(
  secretos: SecretsProvider,
  env: NodeJS.ProcessEnv = process.env,
): Configuracion {
  const entorno = (env.NODE_ENV ?? 'development') as Entorno;
  if (!['development', 'test', 'production'].includes(entorno)) {
    throw new Error(`NODE_ENV no reconocido: ${entorno}`);
  }
  return {
    entorno,
    puerto: entero(env.API_PORT, 3000),
    origenesPermitidos: (env.ALLOWED_ORIGINS ?? 'http://localhost:4200')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    proxiesConfiables: entero(env.TRUST_PROXY, 0),
    db: {
      host: env.DB_HOST ?? 'localhost',
      port: entero(env.DB_PORT, 55432),
      database: env.DB_NAME ?? 'nexus',
      user: 'nexus_app',
      password: secretos.obtener('DB_APP_PASSWORD'),
    },
  };
}
