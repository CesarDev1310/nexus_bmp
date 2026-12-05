/**
 * HU-081: cada hecho suscrito deja una entrega en su misma transacción; se envía después,
 * firmada y con reintentos.
 */
import { randomUUID } from 'node:crypto';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { empresaDe, TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { cifrarSecreto, descifrarSecreto } from '../../../shared/cifrado';
import { CONFIGURACION, type Configuracion } from '../../../shared/configuracion';
import {
  Conflicto,
  ConflictoVersion,
  ErrorValidacion,
  RecursoNoEncontrado,
} from '../../../shared/errores';
import { EventosDeNegocio, type Hecho } from '../../../shared/eventos-negocio';
import {
  type ConsultaPaginada,
  desplazamiento,
  type Pagina,
  pagina,
} from '../../../shared/paginacion';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import { Planificador } from '../../../shared/tareas';
import type { ContextoAcceso } from '../../accesos';
import { type Accion, AuditoriaService } from '../../auditoria';
import { RepositorioEmpresas } from '../../empresas';
import { motivoDeRechazo } from '../domain/destino';
import {
  CABECERA_EVENTO,
  CABECERA_EVENTO_ID,
  CABECERA_FIRMA,
  esperaDeEntrega,
  type EventoWebhook,
  firmar,
  nuevoSecretoDeFirma,
} from '../domain/webhook';
import { type Entrega, RepositorioIntegraciones, type Webhook } from './repositorio';
import { FalloDeEnvio, TransporteWebhook } from './transporte';

export interface DatosWebhook {
  nombre: string;
  url: string;
  eventos: EventoWebhook[];
  activo: boolean;
}

const LOTE = 20;
const RESERVA_SEG = 120;

const nombreEnUso = () =>
  new Conflicto('NOMBRE_EN_USO', 'Ya hay un webhook con ese nombre.', 'nombre');

@Injectable()
export class WebhooksService implements OnModuleInit {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    @Inject(CONFIGURACION) private readonly configuracion: Configuracion,
    private readonly repositorio: RepositorioIntegraciones,
    private readonly empresas: RepositorioEmpresas,
    private readonly auditoria: AuditoriaService,
    private readonly transporte: TransporteWebhook,
    private readonly eventos: EventosDeNegocio,
    private readonly planificador: Planificador,
  ) {}

  onModuleInit(): void {
    this.eventos.alOcurrir((trx, hecho) => this.encolar(trx, hecho));
    this.planificador.registrar({ nombre: 'webhooks', ejecutar: () => this.entregar() });
  }

  listar(empresaId: string): Promise<Webhook[]> {
    return this.db.enEmpresa(empresaId, (trx) => this.repositorio.webhooks(trx));
  }

  /** El secreto de firma solo vuelve al crearlo o al cambiarlo. */
  crear(
    acceso: ContextoAcceso,
    datos: DatosWebhook,
    origen: OrigenPeticion,
  ): Promise<{ id: string; secreto: string }> {
    this.exigirDestino(datos.url);
    const secreto = nuevoSecretoDeFirma();
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const webhook: Webhook = { ...datos, id: randomUUID(), version: 1 };
      const insertado = await this.repositorio.insertarWebhook(
        trx,
        acceso.empresaId,
        webhook,
        this.cifrar(secreto),
        acceso.usuarioId,
        this.reloj.ahora(),
      );
      if (!insertado) throw nombreEnUso();
      await this.auditar(trx, acceso, 'webhook.creacion', webhook, origen);
      return { id: webhook.id, secreto };
    });
  }

  editar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    datos: DatosWebhook,
    origen: OrigenPeticion,
  ): Promise<void> {
    this.exigirDestino(datos.url);
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const actual = await this.existente(trx, id);
      if (actual.version !== version) throw new ConflictoVersion();
      if (await this.repositorio.nombreDeWebhookEnUso(trx, datos.nombre, id)) throw nombreEnUso();
      const webhook: Webhook = { ...datos, id, version };
      await this.repositorio.actualizarWebhook(trx, webhook, acceso.usuarioId, this.reloj.ahora());
      await this.auditar(trx, acceso, 'webhook.modificacion', webhook, origen);
    });
  }

  cambiarSecreto(
    acceso: ContextoAcceso,
    id: string,
    origen: OrigenPeticion,
  ): Promise<{ secreto: string }> {
    const secreto = nuevoSecretoDeFirma();
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const webhook = await this.existente(trx, id);
      await this.repositorio.cambiarSecreto(trx, id, this.cifrar(secreto));
      await this.auditar(trx, acceso, 'webhook.secreto', webhook, origen);
      return { secreto };
    });
  }

  entregas(
    empresaId: string,
    consulta: ConsultaPaginada,
  ): Promise<Pagina<Omit<Entrega, 'cuerpo'>>> {
    return this.db.enEmpresa(empresaId, async (trx) => {
      const { elementos, total } = await this.repositorio.entregas(
        trx,
        consulta.tamano,
        desplazamiento(consulta),
      );
      return pagina(
        elementos.map(({ cuerpo: _, ...entrega }) => entrega),
        total,
        consulta,
      );
    });
  }

  private async encolar(trx: Transaccion, hecho: Hecho): Promise<void> {
    const tipo: EventoWebhook = `${hecho.entidad}.${hecho.evento}`;
    const suscritos = (await this.repositorio.webhooks(trx)).filter(
      (w) => w.activo && w.eventos.includes(tipo),
    );
    if (suscritos.length === 0) return;
    const empresaId = await empresaDe(trx);
    const creada = this.reloj.ahora();
    const eventoId = `${hecho.entidad}:${hecho.entidadId}:${hecho.evento}:${hecho.version}`;
    // Lo mínimo: quien recibe consulta el detalle por la API, con su propia credencial.
    const cuerpo = JSON.stringify({
      id: eventoId,
      tipo,
      ocurrido: creada.toISOString(),
      datos: {
        id: hecho.entidadId,
        estado: hecho.datos.estado ?? null,
        codigo: hecho.datos.codigo ?? null,
      },
    });
    for (const { id: webhookId } of suscritos) {
      await this.repositorio.encolar(trx, empresaId, {
        webhookId,
        eventoId,
        tipo,
        cuerpo,
        creada,
      });
    }
  }

  /** Una empresa suspendida conserva sus entregas para cuando se reactive (HU-004 CA3). */
  async entregar(): Promise<void> {
    const activas = (await this.db.comoPlataforma((trx) => this.empresas.ids(trx))).filter(
      (e) => e.estado === 'Activa',
    );
    for (const { id: empresaId } of activas) {
      const ahora = this.reloj.ahora();
      const lote = await this.db.enEmpresa(empresaId, (trx) =>
        this.repositorio.reclamar(trx, ahora, this.sumar(ahora, RESERVA_SEG), LOTE),
      );
      for (const entrega of lote) await this.intentar(empresaId, entrega);
    }
  }

  private async intentar(empresaId: string, entrega: Entrega): Promise<void> {
    const { webhook, secreto } = await this.db.enEmpresa(empresaId, async (trx) => ({
      webhook: await this.repositorio.webhook(trx, entrega.webhookId),
      secreto: await this.repositorio.secretoDe(trx, entrega.webhookId),
    }));
    let resultado: number | null = null;
    let error: string | null = null;
    const intentos = entrega.intentos + 1;

    if (!webhook?.activo) {
      error = 'WEBHOOK_INACTIVO';
    } else {
      try {
        resultado = await this.transporte.enviar(
          webhook.url,
          {
            'Content-Type': 'application/json',
            [CABECERA_EVENTO]: entrega.tipo,
            [CABECERA_EVENTO_ID]: entrega.eventoId,
            [CABECERA_FIRMA]: firmar(
              descifrarSecreto(secreto, this.configuracion.claveCifrado).toString(),
              entrega.cuerpo,
              this.reloj.ahora(),
            ),
          },
          entrega.cuerpo,
        );
        if (resultado < 200 || resultado >= 300) error = 'RESPUESTA_NO_EXITOSA';
      } catch (fallo) {
        error = fallo instanceof FalloDeEnvio ? fallo.codigo : 'SIN_RESPUESTA';
      }
    }

    const ahora = this.reloj.ahora();
    const exito = error === null;
    const espera = exito || !webhook?.activo ? null : esperaDeEntrega(intentos);
    const estado = exito ? 'Entregada' : espera === null ? 'Fallida' : 'Pendiente';
    await this.db.enEmpresa(empresaId, async (trx) => {
      await this.repositorio.resolver(
        trx,
        entrega.id,
        estado,
        intentos,
        this.sumar(ahora, espera ?? 0),
        estado === 'Pendiente' ? null : ahora,
      );
      await this.repositorio.anotar(trx, empresaId, {
        fecha: ahora,
        credencialId: null,
        webhookId: entrega.webhookId,
        operacion: `webhook ${entrega.tipo}`,
        resultado,
        exito,
        error,
      });
    });
  }

  private exigirDestino(url: string): void {
    const motivo = motivoDeRechazo(url);
    if (motivo) throw new ErrorValidacion(motivo, 'url');
  }

  private async existente(trx: Transaccion, id: string): Promise<Webhook> {
    const webhook = await this.repositorio.webhook(trx, id, true);
    if (!webhook) throw new RecursoNoEncontrado('webhook', id);
    return webhook;
  }

  private cifrar(secreto: string): Buffer {
    return cifrarSecreto(Buffer.from(secreto), this.configuracion.claveCifrado);
  }

  private sumar(fecha: Date, segundos: number): Date {
    return new Date(fecha.getTime() + segundos * 1000);
  }

  private auditar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    accion: Accion,
    webhook: Webhook,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.auditoria.registrar(
      trx,
      acceso.empresaId,
      {
        usuarioId: acceso.usuarioId,
        accion,
        entidad: 'webhook',
        entidadId: webhook.id,
        resultado: 'exito',
        // La dirección puede llevar un token: solo el dominio.
        detalle: {
          nombre: webhook.nombre,
          dominio: new URL(webhook.url).hostname,
          eventos: webhook.eventos.join(', '),
          activo: webhook.activo,
        },
      },
      origen,
    );
  }
}
