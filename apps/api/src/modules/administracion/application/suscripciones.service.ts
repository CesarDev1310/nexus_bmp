/** HU-007: plan contratado y vigencia. */
import { randomUUID } from 'node:crypto';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { CONFIGURACION, type Configuracion } from '../../../shared/configuracion';
import {
  Conflicto,
  ConflictoVersion,
  ErrorValidacion,
  RecursoNoEncontrado,
} from '../../../shared/errores';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import { Planificador } from '../../../shared/tareas';
import { type Accion, AuditoriaService, type Cambio, diferencias } from '../../auditoria';
import { CorreoService } from '../../correo';
import { ConsumoDeEmpresa, type Empresa, RepositorioEmpresas } from '../../empresas';
import { SuperadminService } from '../../identidad';
import { excesos, MEGABYTE } from '../domain/plan';
import {
  type AccionSuscripcion,
  DIAS_DE_AVISO,
  estadoDe,
  type EstadoSuscripcion,
  permitida,
  restarDias,
  sumarMeses,
} from '../domain/suscripcion';
import {
  type AccionHistorial,
  type AvisoPlataforma,
  type Movimiento,
  type Plan,
  RepositorioPlanes,
  RepositorioSuscripciones,
  type Suscripcion,
} from './repositorio-plataforma';

export interface VistaSuscripcion extends Omit<Suscripcion, 'situacion'> {
  estado: EstadoSuscripcion;
}

export const diaEn = (zonaHoraria: string, instante: Date): string =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: zonaHoraria }).format(instante);

@Injectable()
export class SuscripcionesService implements OnModuleInit {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioSuscripciones,
    private readonly empresas: RepositorioEmpresas,
    private readonly superadmins: SuperadminService,
    private readonly correo: CorreoService,
    private readonly auditoria: AuditoriaService,
    private readonly planificador: Planificador,
    private readonly planes: RepositorioPlanes,
    private readonly consumo: ConsumoDeEmpresa,
    @Inject(CONFIGURACION) private readonly configuracion: Configuracion,
  ) {}

  onModuleInit(): void {
    this.planificador.registrar({ nombre: 'suscripciones', ejecutar: () => this.revisar() });
  }

  listar(empresaId: string): Promise<VistaSuscripcion[]> {
    return this.db.enEmpresa(empresaId, async (trx) => {
      const empresa = await this.empresa(trx, empresaId);
      const hoy = diaEn(empresa.zonaHoraria, this.reloj.ahora());
      return (await this.repositorio.deEmpresa(trx)).map(({ situacion, ...resto }) => ({
        ...resto,
        estado: estadoDe({ situacion, fin: resto.fin }, hoy),
      }));
    });
  }

  historial(empresaId: string): Promise<Movimiento[]> {
    return this.db.enEmpresa(empresaId, async (trx) => {
      await this.empresa(trx, empresaId);
      return this.repositorio.historial(trx);
    });
  }

  registrar(
    actorId: string,
    empresaId: string,
    datos: { planId: string; inicio: string; fin: string },
    origen: OrigenPeticion,
  ): Promise<string> {
    this.exigirOrden(datos.inicio, datos.fin);
    const id = randomUUID();
    return this.db.enEmpresa(empresaId, async (trx) => {
      await this.empresa(trx, empresaId);
      const plan = await this.planActivo(trx, datos.planId);
      const nueva = { id, ...datos, plan: plan.nombre, situacion: null, version: 1 };
      if (!(await this.repositorio.insertar(trx, empresaId, nueva, actorId))) {
        throw new Conflicto(
          'YA_TIENE_SUSCRIPCION',
          'La empresa ya tiene una suscripción vigente. Renuévela o cancélela.',
        );
      }
      await this.anotar(trx, empresaId, actorId, 'alta', nueva);
      await this.auditar(
        trx,
        empresaId,
        actorId,
        'suscripcion.creacion',
        id,
        diferencias<Suscripcion>({}, nueva, ['plan', 'inicio', 'fin']),
        origen,
      );
      return id;
    });
  }

  /** CA4: renovar o reactivar exige una nueva fecha de fin. */
  renovar(
    actorId: string,
    empresaId: string,
    id: string,
    version: number,
    fin: string,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.transicion(empresaId, id, version, 'renovar', (trx, actual, hoy) =>
      this.aplicarRenovacion(trx, actorId, empresaId, actual, fin, hoy, origen),
    );
  }

  /**
   * La misma renovación dentro de una transacción de la empresa (HU-071: un pago confirmado).
   * Devuelve el nuevo fin, o nulo si la suscripción ya no admite renovarse.
   */
  async renovarEn(
    trx: Transaccion,
    actorId: string,
    empresaId: string,
    id: string,
    meses: number,
    origen: OrigenPeticion,
  ): Promise<string | null> {
    const empresa = await this.empresa(trx, empresaId);
    const actual = (await this.repositorio.deEmpresa(trx)).find((s) => s.id === id);
    if (!actual) return null;
    const hoy = diaEn(empresa.zonaHoraria, this.reloj.ahora());
    if (!permitida('renovar', estadoDe(actual, hoy))) return null;
    const fin = sumarMeses(actual.fin > hoy ? actual.fin : hoy, meses);
    await this.aplicarRenovacion(trx, actorId, empresaId, actual, fin, hoy, origen);
    return fin;
  }

  private async aplicarRenovacion(
    trx: Transaccion,
    actorId: string,
    empresaId: string,
    actual: Suscripcion,
    fin: string,
    hoy: string,
    origen: OrigenPeticion,
  ): Promise<void> {
    this.exigirOrden(actual.inicio, fin);
    if (fin <= hoy) throw new ErrorValidacion('La nueva fecha de fin debe ser futura.', 'fin');
    await this.guardar(trx, actual, actual.version, { fin, situacion: null }, actorId);
    await this.anotar(trx, empresaId, actorId, 'renovacion', { ...actual, fin });
    await this.auditar(
      trx,
      empresaId,
      actorId,
      'suscripcion.renovacion',
      actual.id,
      diferencias<Suscripcion>(actual, { ...actual, fin, situacion: null }, ['fin', 'situacion']),
      origen,
    );
  }

  cambiarSituacion(
    actorId: string,
    empresaId: string,
    id: string,
    version: number,
    accion: 'suspender' | 'cancelar',
    origen: OrigenPeticion,
  ): Promise<void> {
    const situacion = accion === 'suspender' ? 'Suspendida' : 'Cancelada';
    return this.transicion(empresaId, id, version, accion, async (trx, actual) => {
      await this.guardar(trx, actual, version, { situacion }, actorId);
      await this.anotar(
        trx,
        empresaId,
        actorId,
        accion === 'suspender' ? 'suspension' : 'cancelacion',
        actual,
      );
      await this.auditar(
        trx,
        empresaId,
        actorId,
        'suscripcion.estado',
        id,
        diferencias<Suscripcion>(actual, { ...actual, situacion }, ['situacion']),
        origen,
      );
    });
  }

  /**
   * HU-050 CA4: pasar a un plan con menos cupo se permite; devuelve lo que queda en exceso, y las
   * altas nuevas quedan bloqueadas hasta que el consumo quepa.
   */
  cambiarPlan(
    actorId: string,
    empresaId: string,
    id: string,
    version: number,
    planId: string,
    origen: OrigenPeticion,
  ): Promise<string[]> {
    return this.db.enEmpresa(empresaId, async (trx) => {
      const empresa = await this.empresa(trx, empresaId);
      const actual = (await this.repositorio.deEmpresa(trx)).find((s) => s.id === id);
      if (!actual) throw new RecursoNoEncontrado('suscripcion', id);
      if (actual.version !== version) throw new ConflictoVersion();
      if (actual.situacion === 'Cancelada') {
        throw new Conflicto(
          'TRANSICION_INVALIDA',
          'Una suscripción cancelada no admite esta acción.',
        );
      }
      const plan = await this.planActivo(trx, planId);
      if (plan.id === actual.planId) {
        throw new ErrorValidacion('Elija un plan distinto del actual.', 'planId');
      }
      const cambio = { planId: plan.id, plan: plan.nombre };
      await this.guardar(trx, actual, version, cambio, actorId);
      await this.anotar(trx, empresaId, actorId, 'cambio', { ...actual, ...cambio });
      await this.auditar(
        trx,
        empresaId,
        actorId,
        'suscripcion.plan',
        id,
        diferencias<Suscripcion>(actual, { ...actual, ...cambio }, ['plan']),
        origen,
      );
      const { activos, invitados } = await this.consumo.usuarios(trx);
      return excesos(
        {
          usuarios: activos + invitados,
          bytes: await this.consumo.bytes(trx),
          modulos: empresa.modulos,
        },
        {
          maxUsuarios: plan.maxUsuarios,
          maxBytes: plan.maxAlmacenamientoMb === null ? null : plan.maxAlmacenamientoMb * MEGABYTE,
          modulos: plan.modulos,
        },
      );
    });
  }

  avisos(usuarioId: string): Promise<AvisoPlataforma[]> {
    return this.db.sinEmpresa((trx) => this.repositorio.avisos(trx, usuarioId));
  }

  marcarLeidos(usuarioId: string): Promise<void> {
    return this.db.sinEmpresa((trx) =>
      this.repositorio.marcarLeidos(trx, usuarioId, this.reloj.ahora()),
    );
  }

  /** CA3: vencer no suspende la empresa; avisa a los Superadministradores. */
  async revisar(): Promise<void> {
    const destinatarios = (await this.superadmins.listar()).filter((s) => s.estado === 'Activo');
    // El margen cubre el aviso previo y cualquier diferencia de zona horaria.
    const hoyUtc = this.reloj.ahora().toISOString().slice(0, 10);
    const limite = restarDias(hoyUtc, -(DIAS_DE_AVISO + 2));
    const porRevisar = await this.db.comoPlataforma((t) => this.repositorio.porRevisar(t, limite));
    for (const empresaId of porRevisar) {
      await this.db.enEmpresa(empresaId, async (trx) => {
        const empresa = await this.empresa(trx, empresaId);
        const hoy = diaEn(empresa.zonaHoraria, this.reloj.ahora());
        for (const s of await this.repositorio.deEmpresa(trx)) {
          const estado = estadoDe(s, hoy);
          if (estado !== 'Por vencer' && estado !== 'Vencida') continue;
          const titulo = `Suscripción ${estado.toLowerCase()}: ${empresa.nombreComercial}`;
          const clave = `suscripcion:${s.id}:${s.fin}:${estado}`;
          for (const persona of destinatarios) {
            const nuevo = await this.repositorio.avisar(trx, persona.id, {
              empresaId,
              titulo: titulo.slice(0, 200),
              clave,
              creada: this.reloj.ahora(),
            });
            if (!nuevo) continue;
            await this.correo.encolar(trx, {
              claveEvento: `${clave}:${persona.id}`,
              empresaId: null,
              operativo: false,
              destinatario: persona.correo,
              asunto: `NEXUS: ${titulo}`.slice(0, 200),
              texto: [
                `Empresa: ${empresa.nombreComercial}`,
                `Estado: ${estado}`,
                '',
                `${this.configuracion.urlWeb}/plataforma/empresas/${empresaId}`,
              ].join('\n'),
            });
          }
        }
      });
    }
  }

  private transicion(
    empresaId: string,
    id: string,
    version: number,
    accion: AccionSuscripcion,
    aplicar: (trx: Transaccion, actual: Suscripcion, hoy: string) => Promise<void>,
  ): Promise<void> {
    return this.db.enEmpresa(empresaId, async (trx) => {
      const empresa = await this.empresa(trx, empresaId);
      const actual = (await this.repositorio.deEmpresa(trx)).find((s) => s.id === id);
      if (!actual) throw new RecursoNoEncontrado('suscripcion', id);
      if (actual.version !== version) throw new ConflictoVersion();
      const hoy = diaEn(empresa.zonaHoraria, this.reloj.ahora());
      const estado = estadoDe(actual, hoy);
      if (!permitida(accion, estado)) {
        throw new Conflicto(
          'TRANSICION_INVALIDA',
          `Una suscripción ${estado.toLowerCase()} no admite esta acción.`,
        );
      }
      await aplicar(trx, actual, hoy);
    });
  }

  private async guardar(
    trx: Transaccion,
    actual: Suscripcion,
    version: number,
    cambios: Partial<Pick<Suscripcion, 'fin' | 'situacion' | 'planId' | 'plan'>>,
    actorId: string,
  ): Promise<void> {
    const guardado = await this.repositorio.actualizar(
      trx,
      actual.id,
      version,
      cambios,
      actorId,
      this.reloj.ahora(),
    );
    if (!guardado) throw new ConflictoVersion();
  }

  private async planActivo(trx: Transaccion, id: string): Promise<Plan> {
    const plan = await this.planes.buscar(trx, id);
    if (!plan?.activo) throw new ErrorValidacion('Elija un plan vigente.', 'planId');
    return plan;
  }

  private anotar(
    trx: Transaccion,
    empresaId: string,
    usuarioId: string,
    accion: AccionHistorial,
    s: Pick<Suscripcion, 'id' | 'plan' | 'inicio' | 'fin'>,
  ): Promise<void> {
    return this.repositorio.anotar(trx, empresaId, {
      suscripcionId: s.id,
      accion,
      plan: s.plan,
      inicio: s.inicio,
      fin: s.fin,
      usuarioId,
      fecha: this.reloj.ahora(),
    });
  }

  private exigirOrden(inicio: string, fin: string): void {
    if (fin <= inicio) {
      throw new ErrorValidacion('La fecha de fin debe ser posterior al inicio.', 'fin');
    }
  }

  private async empresa(trx: Transaccion, id: string): Promise<Empresa> {
    const empresa = await this.empresas.detalle(trx, id);
    if (!empresa) throw new RecursoNoEncontrado('empresa', id);
    return empresa;
  }

  private auditar(
    trx: Transaccion,
    empresaId: string,
    actorId: string,
    accion: Accion,
    id: string,
    cambios: Cambio[],
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.auditoria.registrar(
      trx,
      empresaId,
      {
        usuarioId: actorId,
        accion,
        entidad: 'suscripcion',
        entidadId: id,
        resultado: 'exito',
        cambios,
      },
      origen,
    );
  }
}
