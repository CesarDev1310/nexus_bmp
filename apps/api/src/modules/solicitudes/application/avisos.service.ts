import { Injectable } from '@nestjs/common';
import type { Transaccion } from '../../../shared/base-de-datos';
import { NotificacionesService, type TipoAviso } from '../../notificaciones';
import type { Solicitud } from '../domain/solicitud';
import { RepositorioTipos } from './repositorios';

const TITULOS: Record<TipoAviso, (codigo: string) => string> = {
  por_aprobar: (c) => `Solicitud ${c} por aprobar`,
  aprobada: (c) => `Solicitud ${c} aprobada`,
  rechazada: (c) => `Solicitud ${c} rechazada`,
  observada: (c) => `Solicitud ${c} observada`,
  anulada: (c) => `Solicitud ${c} anulada`,
  vencida: (c) => `Etapa vencida en la solicitud ${c}`,
  sin_aprobador: (c) => `Solicitud ${c} sin aprobador`,
  reasignada: (c) => `Se le asignó la solicitud ${c}`,
  delegada: (c) => `Se le delegó la solicitud ${c}`,
};

@Injectable()
export class AvisosService {
  constructor(
    private readonly notificaciones: NotificacionesService,
    private readonly tipos: RepositorioTipos,
  ) {}

  async avisar(
    trx: Transaccion,
    empresaId: string,
    solicitud: Solicitud,
    tipo: TipoAviso,
    destinatarios: string[],
    claveEvento: string,
  ): Promise<void> {
    if (destinatarios.length === 0) return;
    const codigo = solicitud.codigo ?? '';
    const definicion = await this.tipos.buscar(trx, solicitud.tipoId);
    await this.notificaciones.notificar(trx, {
      empresaId,
      destinatarios,
      tipo,
      claveEvento,
      titulo: TITULOS[tipo](codigo),
      solicitudId: solicitud.id,
      correo: { codigo, tipoSolicitud: definicion?.nombre ?? '', estado: solicitud.estado },
    });
  }
}
