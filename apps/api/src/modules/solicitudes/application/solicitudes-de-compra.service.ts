/** Lo que el módulo de compras puede saber de las solicitudes de compra (HU-024 y HU-025). */
import { Injectable } from '@nestjs/common';
import type { Transaccion } from '../../../shared/base-de-datos';
import { Reloj } from '../../../shared/reloj';
import type { LineaCompra } from '../domain/compra';
import { anioEn, codigo } from '../domain/flujo';
import type { EstadoSolicitud, Solicitud } from '../domain/solicitud';
import { RepositorioSolicitudes, RepositorioTipos } from './repositorios';

const MAXIMO_LISTADAS = 500;
const MAXIMO_REPORTE = 50_000;

export interface SolicitudDeCompra {
  id: string;
  codigo: string;
  asunto: string;
  estado: EstadoSolicitud;
  solicitanteId: string;
  areaId: string | null;
  moneda: string;
  tipoCambio: string | null;
  total: string;
  fechaEnvio: Date;
  /** Tal como se enviaron: las órdenes se imputan a cada una por su `id`. */
  lineas: LineaCompra[];
}

@Injectable()
export class SolicitudesDeCompraService {
  constructor(
    private readonly repositorio: RepositorioSolicitudes,
    private readonly tipos: RepositorioTipos,
    private readonly reloj: Reloj,
  ) {}

  /** Null si no es una solicitud de compra que se haya enviado. */
  async buscar(trx: Transaccion, id: string, bloquear = false): Promise<SolicitudDeCompra | null> {
    const tipoId = await this.tipoDeCompra(trx);
    const solicitud = await this.repositorio.buscar(trx, id, bloquear);
    return solicitud && solicitud.tipoId === tipoId ? this.vista(solicitud) : null;
  }

  aprobadas(trx: Transaccion): Promise<SolicitudDeCompra[]> {
    return this.listar(trx, 'Aprobada', MAXIMO_LISTADAS);
  }

  /** HU-082: todas las que se enviaron alguna vez. */
  enviadas(trx: Transaccion): Promise<SolicitudDeCompra[]> {
    return this.listar(trx, undefined, MAXIMO_REPORTE);
  }

  private async listar(
    trx: Transaccion,
    estado: EstadoSolicitud | undefined,
    limite: number,
  ): Promise<SolicitudDeCompra[]> {
    const tipoId = await this.tipoDeCompra(trx);
    if (!tipoId) return [];
    const filas = await this.repositorio.listar(
      trx,
      {
        visibilidad: null,
        tipoId,
        estado,
        zonaHoraria: 'UTC',
        ahora: this.reloj.ahora(),
      },
      'reciente',
      limite,
      0,
    );
    return filas.flatMap((fila) => this.vista(fila) ?? []);
  }

  /** `PREFIJO-AAAA-NNNNNN`, con el año de la zona horaria de la empresa. */
  async numerar(
    trx: Transaccion,
    empresaId: string,
    documento: 'orden',
    prefijo: string,
    zonaHoraria: string,
  ): Promise<string> {
    const anio = anioEn(zonaHoraria, this.reloj.ahora());
    const numero = await this.repositorio.siguienteCorrelativo(trx, empresaId, documento, anio);
    return codigo(prefijo, anio, numero);
  }

  private async tipoDeCompra(trx: Transaccion): Promise<string | null> {
    return (await this.tipos.listar(trx)).find((t) => t.sistema === 'compra')?.id ?? null;
  }

  private vista(solicitud: Solicitud): SolicitudDeCompra | null {
    const { enviado, importe, moneda } = solicitud;
    if (!enviado || !solicitud.codigo || importe === null || moneda === null) return null;
    return {
      id: solicitud.id,
      codigo: solicitud.codigo,
      asunto: enviado.asunto,
      estado: solicitud.estado,
      solicitanteId: solicitud.solicitanteId,
      areaId: solicitud.areaId,
      moneda,
      tipoCambio: solicitud.tipoCambio,
      total: importe,
      fechaEnvio: solicitud.fechaEnvio as Date,
      lineas: enviado.valores.lineas as LineaCompra[],
    };
  }
}
