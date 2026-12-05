/**
 * Envío real de webhooks (HU-081 CA2): resuelve el nombre, exige que todas sus direcciones sean
 * públicas y conecta exactamente a la comprobada, sin seguir redirecciones.
 */
import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import type { LookupFunction } from 'node:net';
import { Injectable } from '@nestjs/common';
import { FalloDeEnvio, TransporteWebhook } from '../application/transporte';
import { direccionPublica, motivoDeRechazo } from '../domain/destino';

const PLAZO_MS = 10_000;

@Injectable()
export class TransporteHttps extends TransporteWebhook {
  async enviar(url: string, cabeceras: Record<string, string>, cuerpo: string): Promise<number> {
    if (motivoDeRechazo(url)) throw new FalloDeEnvio('DESTINO_NO_PERMITIDO');
    const destino = new URL(url);
    const host = destino.hostname.replace(/^\[|\]$/g, '');
    const direcciones = await lookup(host, { all: true }).catch(() => {
      throw new FalloDeEnvio('DESTINO_NO_RESUELVE');
    });
    if (direcciones.length === 0 || !direcciones.every((d) => direccionPublica(d.address))) {
      throw new FalloDeEnvio('DESTINO_NO_PERMITIDO');
    }
    const [elegida] = direcciones;
    const fija: LookupFunction = (_nombre, opciones, listo) => {
      if (opciones.all) listo(null, [elegida]);
      else listo(null, elegida.address, elegida.family);
    };

    return new Promise<number>((resolver, rechazar) => {
      const peticion = request(
        destino,
        {
          method: 'POST',
          lookup: fija,
          agent: false,
          signal: AbortSignal.timeout(PLAZO_MS),
          headers: {
            ...cabeceras,
            'Content-Length': Buffer.byteLength(cuerpo),
            'User-Agent': 'NEXUS-Webhooks/1',
          },
        },
        (respuesta) => {
          // Solo interesa el estado: el contenido no se lee ni se guarda.
          respuesta.destroy();
          resolver(respuesta.statusCode ?? 0);
        },
      );
      peticion.on('error', (error) =>
        rechazar(new FalloDeEnvio(error.name === 'AbortError' ? 'TIEMPO_AGOTADO' : 'SIN_CONEXION')),
      );
      peticion.end(cuerpo);
    });
  }
}
