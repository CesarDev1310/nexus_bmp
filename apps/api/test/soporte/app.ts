import type { Type } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { configurarApp } from '../../src/configurar-app';
import { Reloj } from '../../src/shared/reloj';
import { CLAVE } from './datos';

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
): Promise<NestExpressApplication> {
  const modulo = await Test.createTestingModule({ imports: [AppModule, ...modulos] })
    .overrideProvider(Reloj)
    .useValue(reloj)
    .compile();
  const app = modulo.createNestApplication<NestExpressApplication>({ logger: false });
  configurarApp(app);
  await app.init();
  return app;
}

let ultimaIp = 0;
function ipNueva(): string {
  ultimaIp += 1;
  return `10.${process.pid % 250}.${Math.floor(ultimaIp / 250)}.${(ultimaIp % 250) + 1}`;
}

/**
 * Cliente HTTP con su propio tarro de cookies (las cookies `Secure` no viajan por HTTP con el
 * agente de supertest) y una IP distinta para no compartir límites entre pruebas.
 */
export class Cliente {
  cookies: Record<string, string> = {};

  constructor(
    private readonly app: NestExpressApplication,
    readonly ip = ipNueva(),
  ) {}

  get(ruta: string) {
    return this.enviar('get', ruta);
  }

  post(ruta: string, cuerpo?: object) {
    return this.enviar('post', ruta, cuerpo);
  }

  delete(ruta: string) {
    return this.enviar('delete', ruta);
  }

  login(correo: string, password: string = CLAVE) {
    return this.post('/auth/login', { correo, password });
  }

  private async enviar(metodo: 'get' | 'post' | 'delete', ruta: string, cuerpo?: object) {
    const agente = request(this.app.getHttpServer());
    const peticion = agente[metodo](`/api/v1${ruta}`)
      .set('X-Forwarded-For', this.ip)
      .set('x-nexus-csrf', '1');
    const cookies = Object.entries(this.cookies)
      .map(([nombre, valor]) => `${nombre}=${valor}`)
      .join('; ');
    if (cookies) peticion.set('Cookie', cookies);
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
