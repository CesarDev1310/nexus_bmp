import { randomInt } from 'node:crypto';
import type { Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, type TestingModuleBuilder } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configurarApp } from '../../src/configurar-app';
import { ProveedorCorreo } from '../../src/modules/correo';
import { SalidaRegistro } from '../../src/shared/registro';
import { Reloj } from '../../src/shared/reloj';
import { CLAVE } from './datos';
import { CorreoFalso, RegistroEnMemoria } from './falsos';

export class RelojFalso extends Reloj {
  private instante = new Date('2026-12-03T15:00:00.000Z').getTime();

  ahora(): Date {
    return new Date(this.instante);
  }

  avanzar(segundos: number): void {
    this.instante += segundos * 1000;
  }
}

export async function crearApp(
  reloj: Reloj,
  modulos: Type[] = [],
  ajustar: (constructor: TestingModuleBuilder) => TestingModuleBuilder = (c) => c,
): Promise<NestExpressApplication> {
  const constructor = Test.createTestingModule({ imports: [AppModule, ...modulos] })
    .overrideProvider(Reloj)
    .useValue(reloj)
    .overrideProvider(ProveedorCorreo)
    .useValue(new CorreoFalso())
    .overrideProvider(SalidaRegistro)
    .useValue(new RegistroEnMemoria());
  const modulo = await ajustar(constructor).compile();
  const app = modulo.createNestApplication<NestExpressApplication>({
    logger: false,
    rawBody: true,
  });
  configurarApp(app);
  await app.init();
  return app;
}

// Jest recarga el módulo en cada archivo y la base es la misma: el prefijo evita que dos
// archivos compartan los contadores de límite por IP.
const PREFIJO_IP = `${randomInt(1, 250)}.${randomInt(250)}`;
let ultimaIp = 0;
function ipNueva(): string {
  ultimaIp += 1;
  return `${PREFIJO_IP}.${Math.floor(ultimaIp / 250)}.${(ultimaIp % 250) + 1}`;
}

/**
 * Cliente HTTP con su propio tarro de cookies (las cookies `Secure` no viajan por HTTP con el
 * agente de supertest) y una IP distinta para no compartir límites entre pruebas.
 */
export class Cliente {
  cookies: Record<string, string> = {};

  private cabeceras: Record<string, string> = {};

  constructor(
    private readonly app: NestExpressApplication,
    readonly ip = ipNueva(),
  ) {}

  /** Añade una cabecera a las peticiones siguientes. */
  con(nombre: string, valor: string): this {
    this.cabeceras[nombre] = valor;
    return this;
  }

  get(ruta: string) {
    return this.enviar('get', ruta);
  }

  post(ruta: string, cuerpo?: object) {
    return this.enviar('post', ruta, cuerpo);
  }

  put(ruta: string, cuerpo?: object) {
    return this.enviar('put', ruta, cuerpo);
  }

  delete(ruta: string) {
    return this.enviar('delete', ruta);
  }

  /** Envío `multipart` de un archivo en el campo `archivo`. */
  adjuntar(
    metodo: 'put' | 'post',
    ruta: string,
    contenido: Buffer,
    nombre: string,
    campos: Record<string, string> = {},
  ) {
    return this.enviar(metodo, ruta, undefined, { contenido, nombre, campos });
  }

  /** POST cuya respuesta es un archivo: supertest no conserva los binarios por sí solo. */
  descargar(ruta: string, cuerpo: object) {
    return this.enviar('post', ruta, cuerpo, undefined, true);
  }

  /** GET cuya respuesta es un archivo. */
  bajar(ruta: string) {
    return this.enviar('get', ruta, undefined, undefined, true);
  }

  login(correo: string, password: string = CLAVE) {
    return this.post('/auth/login', { correo, password });
  }

  private async enviar(
    metodo: 'get' | 'post' | 'put' | 'delete',
    ruta: string,
    cuerpo?: object,
    archivo?: { contenido: Buffer; nombre: string; campos: Record<string, string> },
    binario = false,
  ) {
    const agente = request(this.app.getHttpServer());
    const peticion = agente[metodo](`/api/v1${ruta}`)
      .set('X-Forwarded-For', this.ip)
      .set('x-nexus-csrf', '1')
      .set(this.cabeceras);
    const cookies = Object.entries(this.cookies)
      .map(([nombre, valor]) => `${nombre}=${valor}`)
      .join('; ');
    if (cookies) peticion.set('Cookie', cookies);
    if (archivo) {
      for (const [campo, valor] of Object.entries(archivo.campos)) peticion.field(campo, valor);
      peticion.attach('archivo', archivo.contenido, archivo.nombre);
    }
    if (binario) {
      peticion.buffer(true).parse((flujo, terminar) => {
        const trozos: Buffer[] = [];
        flujo.on('data', (trozo: Buffer) => trozos.push(trozo));
        flujo.on('end', () => terminar(null, Buffer.concat(trozos)));
      });
    }
    const respuesta = await (cuerpo ? peticion.send(cuerpo) : peticion);

    for (const linea of cabecerasCookie(respuesta.headers)) {
      const [par] = linea.split(';');
      const [nombre, valor] = par.split('=');
      if (valor) this.cookies[nombre] = valor;
      else delete this.cookies[nombre];
    }
    return respuesta;
  }
}

export function cabecerasCookie(cabeceras: Record<string, unknown>): string[] {
  return (cabeceras['set-cookie'] as string[] | undefined) ?? [];
}

/** Deja pasar tiempo renovando tokens, sin ninguna acción de la persona. */
export async function sinActividad(
  cliente: Cliente,
  reloj: RelojFalso,
  segundos: number,
): Promise<void> {
  let restante = segundos;
  while (restante > 14 * 60) {
    reloj.avanzar(14 * 60);
    restante -= 14 * 60;
    const { status } = await cliente.post('/auth/refresh');
    if (status !== 204) throw new Error(`La renovación devolvió ${status}`);
  }
  reloj.avanzar(restante);
}
