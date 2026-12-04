import { Inject, Injectable } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { CONFIGURACION, type Configuracion } from '../../../shared/configuracion';
import { RecursoNoEncontrado } from '../../../shared/errores';
import { type ConsultaPaginada, type Pagina, pagina } from '../../../shared/paginacion';
import { Reloj } from '../../../shared/reloj';
import { CorreoService } from '../../correo';
import { CuentasService } from '../../identidad';
import {
  type Notificacion,
  RepositorioNotificaciones,
  type TipoAviso,
} from './repositorio-notificaciones';

export interface Aviso {
  empresaId: string;
  destinatarios: string[];
  tipo: TipoAviso;
  /** Identifica el hecho: repetirlo no vuelve a avisar (HU-041 CA3). */
  claveEvento: string;
  titulo: string;
  solicitudId: string;
  /** RN-009: el correo solo lleva código, tipo, estado y enlace. */
  correo: { codigo: string; tipoSolicitud: string; estado: string };
}

/** Matriz de la sección 5: aviso interno y correo. */
@Injectable()
export class NotificacionesService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioNotificaciones,
    private readonly cuentas: CuentasService,
    private readonly correo: CorreoService,
    @Inject(CONFIGURACION) private readonly configuracion: Configuracion,
  ) {}

  /** Dentro de la transacción del hecho; el correo se envía después (HU-020 CA6). */
  async notificar(trx: Transaccion, aviso: Aviso): Promise<void> {
    if (aviso.destinatarios.length === 0) return;
    const estados = await this.cuentas.estados(trx);
    const { codigo, tipoSolicitud, estado } = aviso.correo;
    for (const usuarioId of new Set(aviso.destinatarios)) {
      const cuenta = estados.get(usuarioId);
      // HU-041 CA4.
      if (cuenta?.estado !== 'Activo') continue;
      const nueva = await this.repositorio.insertar(trx, aviso.empresaId, {
        usuarioId,
        tipo: aviso.tipo,
        titulo: aviso.titulo,
        solicitudId: aviso.solicitudId,
        claveEvento: aviso.claveEvento,
        creada: this.reloj.ahora(),
      });
      if (!nueva) continue;
      await this.correo.encolar(trx, {
        claveEvento: `n:${aviso.claveEvento}:${usuarioId}`,
        empresaId: aviso.empresaId,
        operativo: true,
        destinatario: cuenta.correo,
        asunto: `NEXUS: ${aviso.titulo}`,
        texto: [
          `Código: ${codigo}`,
          `Tipo: ${tipoSolicitud}`,
          `Estado: ${estado}`,
          '',
          `${this.configuracion.urlWeb}/solicitudes/${aviso.solicitudId}`,
        ].join('\n'),
      });
    }
  }

  async listar(
    empresaId: string,
    usuarioId: string,
    consulta: ConsultaPaginada,
  ): Promise<Pagina<Notificacion>> {
    const { elementos, total } = await this.db.enEmpresa(empresaId, (trx) =>
      this.repositorio.listar(trx, usuarioId, consulta),
    );
    return pagina(elementos, total, consulta);
  }

  noLeidas(empresaId: string, usuarioId: string): Promise<number> {
    return this.db.enEmpresa(empresaId, (trx) => this.repositorio.noLeidas(trx, usuarioId));
  }

  async marcarLeidas(empresaId: string, usuarioId: string, id?: string): Promise<void> {
    const hecho = await this.db.enEmpresa(empresaId, (trx) =>
      this.repositorio.marcarLeidas(trx, usuarioId, this.reloj.ahora(), id),
    );
    if (!hecho && id) throw new RecursoNoEncontrado('notificacion', id);
  }
}
