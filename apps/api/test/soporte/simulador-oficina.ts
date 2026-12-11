/**
 * Imita lo que se usa de Google y Microsoft: autorización con PKCE, tokens, revocación,
 * calendario y envío de correo.
 */
import { createHash, randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface Llamada {
  metodo: string;
  ruta: string;
  cuerpo: string;
  autorizacion: string | null;
}

export class SimuladorOficina {
  readonly llamadas: Llamada[] = [];
  /** Con verdadero, calendario y correo responden 500. */
  caido = false;
  /** Código de autorización y el reto PKCE con el que se pidió. */
  private readonly codigos = new Map<string, string>();
  private tokens = 0;

  private constructor(
    private readonly servidor: Server,
    readonly url: string,
  ) {}

  /** `puerto` fijo para la demostración; 0 deja que el sistema elija uno libre. */
  static async abrir(puerto = 0): Promise<SimuladorOficina> {
    const servidor = createServer();
    await new Promise<void>((listo) => servidor.listen(puerto, '127.0.0.1', listo));
    const { port } = servidor.address() as AddressInfo;
    const simulador = new SimuladorOficina(servidor, `http://127.0.0.1:${port}`);
    const url = simulador.url;
    servidor.on('request', (peticion, respuesta) => {
      let cuerpo = '';
      peticion.on('data', (parte) => (cuerpo += parte));
      peticion.on('end', () => {
        const llamada = {
          metodo: peticion.method!,
          ruta: peticion.url!,
          cuerpo,
          autorizacion: peticion.headers.authorization ?? null,
        };
        simulador.llamadas.push(llamada);
        // Pantalla de consentimiento del proveedor, solo para recorrerla en un navegador: acepta
        // sola y vuelve a la aplicación con el código y el estado, como lo haría el proveedor real.
        if (peticion.method === 'GET' && peticion.url?.includes('/autorizar?')) {
          const destino = new URL(`${url}${peticion.url}`);
          const { codigo, estado } = simulador.consentir(destino.toString());
          const retorno = new URL(destino.searchParams.get('redirect_uri')!);
          retorno.searchParams.set('code', codigo);
          retorno.searchParams.set('state', estado);
          respuesta.writeHead(302, { Location: retorno.toString(), Connection: 'close' });
          respuesta.end();
          return;
        }
        const [estado, datos] = simulador.atender(llamada);
        respuesta.writeHead(estado, { 'Content-Type': 'application/json', Connection: 'close' });
        respuesta.end(datos ? JSON.stringify(datos) : undefined);
      });
    });
    return simulador;
  }

  cerrar(): Promise<void> {
    return new Promise((listo) => this.servidor.close(() => listo()));
  }

  limpiar(): void {
    this.llamadas.length = 0;
    this.caido = false;
  }

  /** La persona acepta en la pantalla del proveedor: devuelve el código y el estado. */
  consentir(url: string): { codigo: string; estado: string } {
    const consulta = new URL(url).searchParams;
    const codigo = randomUUID();
    this.codigos.set(codigo, consulta.get('code_challenge')!);
    return { codigo, estado: consulta.get('state')! };
  }

  de(metodo: string, parte: string): Llamada[] {
    return this.llamadas.filter((l) => l.metodo === metodo && l.ruta.includes(parte));
  }

  private atender({ metodo, ruta, cuerpo, autorizacion }: Llamada): [number, object?] {
    if (ruta.endsWith('/token')) return this.token(new URLSearchParams(cuerpo));
    if (ruta === '/google/revocar') return [200, {}];
    if (!autorizacion?.startsWith('Bearer acceso-')) return [401, {}];
    if (this.caido) return [500, {}];
    if (ruta.endsWith('sendMail') || ruta.endsWith('messages/send')) return [202, {}];
    if (metodo === 'DELETE') return [204];
    const id = metodo === 'PATCH' ? decodeURIComponent(ruta.split('/').at(-1)!) : randomUUID();
    return [200, { id }];
  }

  private token(datos: URLSearchParams): [number, object?] {
    if (datos.get('grant_type') === 'authorization_code') {
      const reto = this.codigos.get(datos.get('code')!);
      const calculado = createHash('sha256')
        .update(datos.get('code_verifier') ?? '')
        .digest('base64url');
      if (reto !== calculado) return [400, { error: 'invalid_grant' }];
      this.codigos.delete(datos.get('code')!);
    }
    this.tokens += 1;
    const identidad = Buffer.from(JSON.stringify({ email: 'agenda@empresa.test' })).toString(
      'base64url',
    );
    return [
      200,
      {
        access_token: `acceso-${this.tokens}`,
        refresh_token: `refresco-${this.tokens}`,
        expires_in: 3600,
        id_token: `x.${identidad}.y`,
      },
    ];
  }
}
