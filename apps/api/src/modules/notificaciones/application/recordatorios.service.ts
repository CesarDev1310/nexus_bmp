/**
 * HU-065: recuerda lo que sigue pendiente. Cada módulo dice qué tiene pendiente; aquí se
 * decide si ya toca insistir.
 */
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { ErrorValidacion } from '../../../shared/errores';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import { Planificador } from '../../../shared/tareas';
import { AuditoriaService } from '../../auditoria';
import { RepositorioEmpresas } from '../../empresas';
import {
  type EventoRecordable,
  EVENTOS_RECORDABLES,
  type ReglaRecordatorio,
  toca,
} from '../domain/recordatorios';
import { type Aviso, NotificacionesService } from './notificaciones.service';
import { RepositorioRecordatorios } from './repositorio-recordatorios';

export interface Pendiente {
  /** Cambia cuando lo pendiente pasa a ser otra cosa, y los recordatorios empiezan de nuevo. */
  clave: string;
  desde: Date;
  aviso: Omit<Aviso, 'empresaId' | 'claveEvento' | 'tipo'>;
}

export type FuenteDePendientes = (trx: Transaccion, empresaId: string) => Promise<Pendiente[]>;

export interface ConfiguracionRecordatorio {
  evento: EventoRecordable;
  cadaHoras: number | null;
  maximo: number | null;
}

@Injectable()
export class RecordatoriosService implements OnModuleInit {
  private readonly fuentes = new Map<EventoRecordable, FuenteDePendientes>();

  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioRecordatorios,
    private readonly notificaciones: NotificacionesService,
    private readonly empresas: RepositorioEmpresas,
    private readonly auditoria: AuditoriaService,
    private readonly planificador: Planificador,
  ) {}

  onModuleInit(): void {
    this.planificador.registrar({ nombre: 'recordatorios', ejecutar: () => this.revisar() });
  }

  registrar(evento: EventoRecordable, fuente: FuenteDePendientes): void {
    this.fuentes.set(evento, fuente);
  }

  configuracion(empresaId: string): Promise<ConfiguracionRecordatorio[]> {
    return this.db.enEmpresa(empresaId, async (trx) => {
      const reglas = await this.repositorio.reglas(trx);
      return EVENTOS_RECORDABLES.map((evento) => {
        const regla = reglas.find((r) => r.evento === evento);
        return { evento, cadaHoras: regla?.cadaHoras ?? null, maximo: regla?.maximo ?? null };
      });
    });
  }

  /** Reemplaza la configuración: lo que no venga deja de recordarse. */
  configurar(
    empresaId: string,
    usuarioId: string,
    reglas: ReglaRecordatorio[],
    origen: OrigenPeticion,
  ): Promise<void> {
    if (new Set(reglas.map((r) => r.evento)).size !== reglas.length) {
      throw new ErrorValidacion('Cada evento se configura una sola vez.', 'reglas');
    }
    return this.db.enEmpresa(empresaId, async (trx) => {
      await this.repositorio.guardarReglas(trx, empresaId, reglas);
      await this.auditoria.registrar(
        trx,
        empresaId,
        {
          usuarioId,
          accion: 'recordatorios.configuracion',
          entidad: 'empresa',
          entidadId: empresaId,
          resultado: 'exito',
          detalle: {
            reglas: reglas.map((r) => `${r.evento}: ${r.cadaHoras} h × ${r.maximo}`).join('; '),
          },
        },
        origen,
      );
    });
  }

  /** Una empresa suspendida no recibe recordatorios (HU-004 CA3). */
  async revisar(): Promise<void> {
    const activas = (await this.db.comoPlataforma((trx) => this.empresas.ids(trx))).filter(
      (e) => e.estado === 'Activa',
    );
    for (const { id } of activas) await this.db.enEmpresa(id, (trx) => this.recordar(trx, id));
  }

  private async recordar(trx: Transaccion, empresaId: string): Promise<void> {
    const ahora = this.reloj.ahora();
    for (const regla of await this.repositorio.reglas(trx)) {
      const pendientes = (await this.fuentes.get(regla.evento)?.(trx, empresaId)) ?? [];
      const hechos = await this.repositorio.enviados(
        trx,
        regla.evento,
        pendientes.map((p) => p.clave),
      );
      for (const { clave, desde, aviso } of pendientes) {
        const previos = hechos.get(clave);
        if (!toca(regla, previos, desde, ahora)) continue;
        const numero = (previos?.enviados ?? 0) + 1;
        const anotado = await this.repositorio.anotar(trx, empresaId, regla.evento, clave, {
          enviados: numero,
          ultimo: ahora,
        });
        if (!anotado) continue;
        await this.notificaciones.notificar(trx, {
          ...aviso,
          empresaId,
          tipo: regla.evento,
          claveEvento: `rec:${regla.evento}:${clave}:${numero}`,
          titulo: `Recordatorio: ${aviso.titulo}`.slice(0, 200),
          asunto: `Recordatorio: ${aviso.asunto ?? aviso.titulo}`.slice(0, 190),
        });
      }
    }
  }
}
