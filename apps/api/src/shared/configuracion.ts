import { SecretsProvider } from './secretos';

export type Entorno = 'development' | 'test' | 'production';

export interface Configuracion {
  entorno: Entorno;
  puerto: number;
  origenesPermitidos: string[];
  proxiesConfiables: number;
  /** URL pública de la web, para los enlaces de los correos. */
  urlWeb: string;
  db: { host: string; port: number; database: string; user: string; password: string };
  almacen: {
    endpoint: string;
    region: string;
    bucket: string;
    accessKey: string;
    secretKey: string;
  };
  correo: {
    host: string;
    puerto: number;
    usuario: string | null;
    password: string | null;
    remitente: string;
    alertas: string;
  };
  antivirus: { modo: 'clamav' | 'simulado'; host: string; puerto: number };
  /** `ninguno`: no hay proveedor de mensajes de texto (HU-080 CA4). */
  sms: 'simulado' | 'ninguno';
  claveCifrado: Buffer;
  tokenMetricas: string;
  tareas: { activas: boolean; intervaloSeg: number };
  /** HU-049: aplicaciones OAuth registradas; nulo mientras no existan. */
  oficina: {
    /** Dirección de un simulador local. No se admite en producción. */
    simulador: string | null;
    microsoft: ClienteOauth | null;
    google: ClienteOauth | null;
  };
}

export interface ClienteOauth {
  clientId: string;
  clientSecret: string;
}

export const CONFIGURACION = Symbol('CONFIGURACION');

/** Hosts de los simuladores. Fuera de producción no se admite otro proveedor de correo. */
const SIMULADORES_CORREO = new Set(['localhost', '127.0.0.1', '::1', 'correo']);

function entero(valor: string | undefined, porDefecto: number): number {
  if (valor === undefined || valor === '') return porDefecto;
  const numero = Number(valor);
  if (!Number.isInteger(numero) || numero < 0) throw new Error(`Número inválido: ${valor}`);
  return numero;
}

function clave32(hex: string, nombre: string): Buffer {
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error(`${nombre} debe tener 64 caracteres hex`);
  return Buffer.from(hex, 'hex');
}

export function cargarConfiguracion(
  secretos: SecretsProvider,
  env: NodeJS.ProcessEnv = process.env,
): Configuracion {
  const entorno = (env.NODE_ENV ?? 'development') as Entorno;
  if (!['development', 'test', 'production'].includes(entorno)) {
    throw new Error(`NODE_ENV no reconocido: ${entorno}`);
  }
  // La pila local de contenedores corre en modo producción pero contra los simuladores.
  const produccionReal = entorno === 'production' && env.SERVICIOS_LOCALES !== '1';

  const smtpHost = env.SMTP_HOST || 'localhost';
  if (!produccionReal && !SIMULADORES_CORREO.has(smtpHost)) {
    throw new Error('Fuera de producción el correo solo puede ir al simulador (HU-079 CA4).');
  }
  const antivirus = env.ANTIVIRUS_MODO || 'clamav';
  if (antivirus !== 'clamav' && antivirus !== 'simulado') {
    throw new Error(`ANTIVIRUS_MODO no reconocido: ${antivirus}`);
  }
  if (entorno === 'production' && antivirus === 'simulado') {
    throw new Error('El antimalware simulado no se admite en producción.');
  }

  const sms = env.SMS_MODO || (produccionReal ? 'ninguno' : 'simulado');
  if (sms !== 'simulado' && sms !== 'ninguno') throw new Error(`SMS_MODO no reconocido: ${sms}`);
  if (produccionReal && sms === 'simulado') {
    throw new Error('El envío simulado de mensajes de texto no se admite en producción.');
  }

  const simulador = env.OFICINA_SIMULADOR_URL?.replace(/\/+$/, '') || null;
  if (simulador && produccionReal) {
    throw new Error('El simulador de oficina no se admite en producción.');
  }
  const clienteOauth = (nombre: string): ClienteOauth | null => {
    if (simulador) return { clientId: 'simulador', clientSecret: 'simulador' };
    const clientId = env[`OFICINA_${nombre}_CLIENT_ID`];
    // Fuera de producción no se envía correo ni se escribe en calendarios reales (HU-079 CA4).
    if (!clientId || !produccionReal) return null;
    return { clientId, clientSecret: secretos.obtener(`OFICINA_${nombre}_CLIENT_SECRET`) };
  };

  return {
    entorno,
    puerto: entero(env.API_PORT, 3000),
    origenesPermitidos: (env.ALLOWED_ORIGINS ?? 'http://localhost:4200')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    proxiesConfiables: entero(env.TRUST_PROXY, 0),
    urlWeb: (env.APP_URL || 'http://localhost:4200').replace(/\/+$/, ''),
    db: {
      host: env.DB_HOST ?? 'localhost',
      port: entero(env.DB_PORT, 55432),
      database: env.DB_NAME ?? 'nexus',
      user: 'nexus_app',
      password: secretos.obtener('DB_APP_PASSWORD'),
    },
    almacen: {
      endpoint: env.S3_ENDPOINT || 'http://localhost:57070',
      region: env.S3_REGION || 'us-east-1',
      bucket: env.S3_BUCKET || 'nexus',
      accessKey: secretos.obtener('S3_ACCESS_KEY'),
      secretKey: secretos.obtener('S3_SECRET_KEY'),
    },
    correo: {
      host: smtpHost,
      puerto: entero(env.SMTP_PORT, 51025),
      usuario: env.SMTP_USER || null,
      password: env.SMTP_USER ? secretos.obtener('SMTP_PASSWORD') : null,
      remitente: env.CORREO_REMITENTE || 'NEXUS <no-responder@nexus.test>',
      alertas: env.ALERTAS_CORREO || 'operaciones@nexus.test',
    },
    antivirus: {
      modo: antivirus,
      host: env.CLAMAV_HOST || 'localhost',
      puerto: entero(env.CLAMAV_PORT, 53310),
    },
    sms,
    claveCifrado: clave32(secretos.obtener('APP_ENCRYPTION_KEY'), 'APP_ENCRYPTION_KEY'),
    tokenMetricas: secretos.obtener('METRICS_TOKEN'),
    tareas: {
      activas: env.TAREAS_ACTIVAS !== '0' && entorno !== 'test',
      intervaloSeg: entero(env.TAREAS_INTERVALO_SEG, 15),
    },
    oficina: {
      simulador,
      microsoft: clienteOauth('MICROSOFT'),
      google: clienteOauth('GOOGLE'),
    },
  };
}
