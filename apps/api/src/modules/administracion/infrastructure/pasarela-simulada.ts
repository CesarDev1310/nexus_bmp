import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { Configuracion } from '../../../shared/configuracion';
import { firmaValida, firmar } from '../domain/pagos';
import {
  type DatosSesion,
  type EventoDePago,
  PasarelaPagos,
  type ResultadoDeCobro,
  type SesionDePago,
} from '../application/pasarela-pagos';

export const RUTA_SIMULADOR = '/api/v1/pagos/simulador';

export interface DatosDeSesionSimulada {
  pagoId: string;
  monto: number;
  moneda: string;
  descripcion: string;
  guardarMetodo: boolean;
  retorno: string;
}

/**
 * Pasarela de demostración y de pruebas. Funciona como un proveedor real: tiene su propia página
 * donde se escribe la tarjeta (que NEXUS nunca recibe), cobra con referencias y avisa por webhook
 * firmado. La sesión no se guarda: viaja firmada en su propio identificador.
 */
@Injectable()
export class PasarelaSimulada extends PasarelaPagos {
  readonly id = 'simulado';
  readonly disponible = true;
  readonly demostracion = true;

  constructor(private readonly secreto: Buffer) {
    super();
  }

  crearSesion(datos: DatosSesion): Promise<SesionDePago> {
    const contenido: DatosDeSesionSimulada = {
      pagoId: datos.pagoId,
      monto: datos.monto,
      moneda: datos.moneda,
      descripcion: datos.descripcion,
      guardarMetodo: datos.guardarMetodo,
      retorno: datos.retorno,
    };
    const carga = Buffer.from(JSON.stringify(contenido)).toString('base64url');
    const sesionExterna = `sim_${carga}.${this.sello(carga)}`;
    return Promise.resolve({ sesionExterna, urlPago: `${RUTA_SIMULADOR}/${sesionExterna}` });
  }

  /** Lo que la página del simulador necesita; nulo si la sesión fue alterada. */
  abrirSesion(sesionExterna: string): DatosDeSesionSimulada | null {
    const [encabezado, sello] = sesionExterna.split('.');
    if (!encabezado?.startsWith('sim_') || !sello) return null;
    const carga = encabezado.slice(4);
    const esperado = Buffer.from(this.sello(carga));
    const recibido = Buffer.from(sello);
    if (esperado.length !== recibido.length || !timingSafeEqual(esperado, recibido)) return null;
    try {
      return JSON.parse(Buffer.from(carga, 'base64url').toString('utf8')) as DatosDeSesionSimulada;
    } catch {
      return null;
    }
  }

  cobrar(datos: { referencia: string }): Promise<ResultadoDeCobro> {
    return Promise.resolve(
      datos.referencia.startsWith('sim_no_')
        ? { resultado: 'fallido', error: 'tarjeta_rechazada' }
        : { resultado: 'pagado', error: null },
    );
  }

  leerEvento(cuerpo: Buffer, firma: string | undefined, ahora: Date): EventoDePago | null {
    if (!firmaValida(this.secreto.toString('hex'), firma, cuerpo, ahora)) return null;
    try {
      const e = JSON.parse(cuerpo.toString('utf8')) as Partial<EventoDePago>;
      if (
        typeof e.id !== 'string' ||
        typeof e.sesionExterna !== 'string' ||
        (e.tipo !== 'pago.exitoso' && e.tipo !== 'pago.fallido')
      ) {
        return null;
      }
      return {
        id: e.id,
        tipo: e.tipo,
        sesionExterna: e.sesionExterna,
        metodo: e.metodo ?? null,
        error: e.error ?? null,
      };
    } catch {
      return null;
    }
  }

  /** El simulador firma lo que envía, igual que un proveedor real. */
  emitir(evento: Omit<EventoDePago, 'id'>, ahora: Date): { cuerpo: Buffer; firma: string } {
    const cuerpo = Buffer.from(
      JSON.stringify({ ...evento, id: `evt_${randomBytes(12).toString('hex')}` }),
    );
    return { cuerpo, firma: this.cabecera(cuerpo, ahora) };
  }

  /** Cabecera de firma de un cuerpo dado; las pruebas la usan para repetir un evento. */
  cabecera(cuerpo: Buffer, ahora: Date): string {
    const marca = ahora.getTime();
    return `t=${marca},v1=${firmar(this.secreto.toString('hex'), marca, cuerpo)}`;
  }

  private sello(carga: string): string {
    return createHmac('sha256', this.secreto).update('sesion.').update(carga).digest('base64url');
  }
}

export class PasarelaNinguna extends PasarelaPagos {
  readonly id = 'ninguno';
  readonly disponible = false;
  readonly demostracion = false;

  crearSesion(): Promise<SesionDePago> {
    return Promise.reject(new Error('Sin pasarela de pagos'));
  }

  cobrar(): Promise<ResultadoDeCobro> {
    return Promise.reject(new Error('Sin pasarela de pagos'));
  }

  leerEvento(): EventoDePago | null {
    return null;
  }
}

export function crearPasarela(configuracion: Configuracion): PasarelaPagos {
  return configuracion.pagos.proveedor === 'simulado'
    ? new PasarelaSimulada(configuracion.pagos.secretoWebhook)
    : new PasarelaNinguna();
}
