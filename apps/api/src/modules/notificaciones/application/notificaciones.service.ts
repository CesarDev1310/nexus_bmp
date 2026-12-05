import { Inject, Injectable } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { CONFIGURACION, type Configuracion } from '../../../shared/configuracion';
import { ErrorValidacion, RecursoNoEncontrado } from '../../../shared/errores';
import { type ConsultaPaginada, type Pagina, pagina } from '../../../shared/paginacion';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import { AuditoriaService, diferencias } from '../../auditoria';
import { CorreoService } from '../../correo';
import { CuentasService } from '../../identidad';
import {
  type Canales,
  type Evento,
  EVENTOS_OBLIGATORIOS,
  preferenciasDe,
  type TipoAviso,
  TIPOS_AVISO,
} from '../domain/preferencias';
import { type Notificacion, RepositorioNotificaciones } from './repositorio-notificaciones';

export interface Aviso {
  empresaId: string;
  destinatarios: string[];
  tipo: TipoAviso;
  /** Identifica el hecho: repetirlo no vuelve a avisar (HU-041 CA3). */
  claveEvento: string;
  titulo: string;
  /** Asunto del correo cuando el título lleva nombres que no deben salir (RN-009). */
  asunto?: string;
  /** La solicitud del aviso, o `enlace` cuando nace de otra cosa. */
  solicitudId?: string;
  enlace?: string;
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
    private readonly auditoria: AuditoriaService,
    @Inject(CONFIGURACION) private readonly configuracion: Configuracion,
  ) {}

  /** Dentro de la transacción del hecho; el correo se envía después (HU-020 CA6). */
  async notificar(trx: Transaccion, aviso: Aviso): Promise<void> {
    if (aviso.destinatarios.length === 0) return;
    const estados = await this.cuentas.estados(trx);
    const { codigo, tipoSolicitud, estado } = aviso.correo;
    const destino = aviso.enlace ?? `/solicitudes/${aviso.solicitudId}`;
    for (const usuarioId of new Set(aviso.destinatarios)) {
      const cuenta = estados.get(usuarioId);
      // HU-041 CA4.
      if (cuenta?.estado !== 'Activo') continue;
      // HU-064: cada persona elige los canales; el correo no se repite por su propia clave.
      const canales = (await this.repositorio.preferencias(trx, usuarioId)).get(aviso.tipo);
      if (canales?.interna !== false) {
        const nueva = await this.repositorio.insertar(trx, aviso.empresaId, {
          usuarioId,
          tipo: aviso.tipo,
          titulo: aviso.titulo,
          solicitudId: aviso.solicitudId ?? null,
          enlace: aviso.enlace ?? null,
          claveEvento: aviso.claveEvento,
          creada: this.reloj.ahora(),
        });
        if (!nueva) continue;
      }
      if (canales?.correo === false) continue;
      await this.correo.encolar(trx, {
        claveEvento: `n:${aviso.claveEvento}:${usuarioId}`,
        empresaId: aviso.empresaId,
        operativo: true,
        destinatario: cuenta.correo,
        asunto: `NEXUS: ${aviso.asunto ?? aviso.titulo}`,
        texto: [
          `Código: ${codigo}`,
          `Tipo: ${tipoSolicitud}`,
          `Estado: ${estado}`,
          '',
          `${this.configuracion.urlWeb}${destino}`,
        ].join('\n'),
      });
    }
  }

  preferencias(empresaId: string, usuarioId: string): Promise<Evento[]> {
    return this.db.enEmpresa(empresaId, async (trx) =>
      preferenciasDe(await this.repositorio.preferencias(trx, usuarioId)),
    );
  }

  guardarPreferencias(
    empresaId: string,
    usuarioId: string,
    eventos: ({ evento: string } & Canales)[],
    origen: OrigenPeticion,
  ): Promise<void> {
    for (const { evento } of eventos) {
      // CA2.
      if (EVENTOS_OBLIGATORIOS.some((o) => o.evento === evento)) {
        throw new ErrorValidacion('Ese aviso no se puede desactivar.', 'eventos');
      }
      if (!(TIPOS_AVISO as readonly string[]).includes(evento)) {
        throw new ErrorValidacion('Evento desconocido.', 'eventos');
      }
    }
    return this.db.enEmpresa(empresaId, async (trx) => {
      const antes = preferenciasDe(await this.repositorio.preferencias(trx, usuarioId));
      for (const { evento, interna, correo } of eventos) {
        await this.repositorio.guardarPreferencia(trx, empresaId, usuarioId, evento as TipoAviso, {
          interna,
          correo,
        });
      }
      const despues = preferenciasDe(await this.repositorio.preferencias(trx, usuarioId));
      const resumen = (lista: Evento[]) => ({
        desactivados: lista.flatMap((e) => [
          ...(e.interna ? [] : [`${e.evento}: interna`]),
          ...(e.correo ? [] : [`${e.evento}: correo`]),
        ]),
      });
      await this.auditoria.registrar(
        trx,
        empresaId,
        {
          usuarioId,
          accion: 'preferencias.modificacion',
          entidad: 'preferencias',
          entidadId: usuarioId,
          resultado: 'exito',
          cambios: diferencias(resumen(antes), resumen(despues), ['desactivados']),
        },
        origen,
      );
    });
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
