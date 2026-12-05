/**
 * HU-037: aviso al asignar, el día en que vence (24 h antes de terminar el plazo) y cuando ya
 * venció. Sobre lo completado o cancelado no se avisa.
 */
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { diaEn, inicioDelDia, sumarDias } from '../../../shared/fechas';
import { Reloj } from '../../../shared/reloj';
import { Planificador } from '../../../shared/tareas';
import type { ContextoAcceso } from '../../accesos';
import { type Empresa, RepositorioEmpresas } from '../../empresas';
import { NotificacionesService, type Pendiente, RecordatoriosService } from '../../notificaciones';
import { abierta } from '../domain/tarea';
import { RepositorioTareas, type Tarea, type TareaPorAvisar } from './repositorio-tareas';

@Injectable()
export class AvisosDeTareas implements OnModuleInit {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioTareas,
    private readonly empresas: RepositorioEmpresas,
    private readonly notificaciones: NotificacionesService,
    private readonly recordatorios: RecordatoriosService,
    private readonly planificador: Planificador,
  ) {}

  onModuleInit(): void {
    this.planificador.registrar({ nombre: 'avisos-tareas', ejecutar: () => this.revisar() });
    this.recordatorios.registrar('tarea_vencida', (trx, empresaId) =>
      this.pendientes(trx, empresaId),
    );
  }

  /** CA1: al asignar. Quien se la asigna a sí mismo ya lo sabe. */
  async asignada(trx: Transaccion, acceso: ContextoAcceso, tarea: Tarea): Promise<void> {
    const { responsableId } = tarea;
    if (!responsableId || responsableId === acceso.usuarioId || !abierta(tarea.estado)) return;
    await this.notificaciones.notificar(trx, {
      ...contenido(tarea, `Se le asignó la tarea "${tarea.titulo}"`, 'Asignada'),
      empresaId: acceso.empresaId,
      destinatarios: [responsableId],
      tipo: 'tarea_asignada',
      claveEvento: `tarea_asignada:${tarea.id}:${tarea.version}`,
    });
  }

  async revisar(): Promise<void> {
    const activas = (await this.db.comoPlataforma((trx) => this.empresas.ids(trx))).filter(
      (e) => e.estado === 'Activa',
    );
    for (const { id } of activas) await this.db.enEmpresa(id, (trx) => this.avisar(trx, id));
  }

  private async avisar(trx: Transaccion, empresaId: string): Promise<void> {
    const empresa = await this.empresa(trx, empresaId);
    if (!empresa) return;
    const hoy = diaEn(empresa.zonaHoraria, this.reloj.ahora());
    for (const tarea of await this.repositorio.porAvisar(trx, hoy)) {
      const vencida = tarea.fechaLimite < hoy;
      const clave = `${tarea.fechaLimite}:${tarea.responsableId}`;
      if ((vencida ? tarea.avisadaVencida : tarea.avisadaPorVencer) === clave) continue;
      await this.notificaciones.notificar(trx, {
        ...aviso(tarea, vencida),
        empresaId,
        destinatarios: [tarea.responsableId],
        tipo: vencida ? 'tarea_vencida' : 'tarea_por_vencer',
        claveEvento: `tarea_${vencida ? 'vencida' : 'por_vencer'}:${tarea.id}:${clave}`,
      });
      await this.repositorio.marcarAvisada(
        trx,
        tarea.id,
        vencida ? 'vencida' : 'por_vencer',
        clave,
      );
    }
  }

  /** HU-065: las vencidas se recuerdan mientras sigan abiertas. */
  private async pendientes(trx: Transaccion, empresaId: string): Promise<Pendiente[]> {
    const empresa = await this.empresa(trx, empresaId);
    if (!empresa) return [];
    const { zonaHoraria } = empresa;
    const hoy = diaEn(zonaHoraria, this.reloj.ahora());
    return (await this.repositorio.porAvisar(trx, sumarDias(hoy, -1))).map((tarea) => ({
      clave: `${tarea.id}:${tarea.fechaLimite}:${tarea.responsableId}`,
      desde: inicioDelDia(sumarDias(tarea.fechaLimite, 1), zonaHoraria),
      aviso: { ...aviso(tarea, true), destinatarios: [tarea.responsableId] },
    }));
  }

  private async empresa(trx: Transaccion, id: string): Promise<Empresa | null> {
    const empresa = await this.empresas.detalle(trx, id);
    return empresa?.modulos.includes('tareas') ? empresa : null;
  }
}

/** RN-009: el título de la tarea queda en el aviso interno, no en el correo. */
function contenido(
  tarea: { id: string; titulo: string; fechaLimite: string },
  titulo: string,
  estado: string,
) {
  return {
    titulo: titulo.slice(0, 200),
    asunto: `Tarea: ${estado.toLowerCase()}`,
    enlace: `/tareas/${tarea.id}`,
    correo: { codigo: tarea.fechaLimite, tipoSolicitud: 'Tarea', estado },
  };
}

const aviso = (tarea: TareaPorAvisar, vencida: boolean) =>
  contenido(
    tarea,
    `La tarea "${tarea.titulo}" ${vencida ? 'venció' : 'vence hoy'}`,
    vencida ? 'Vencida' : 'Vence hoy',
  );
