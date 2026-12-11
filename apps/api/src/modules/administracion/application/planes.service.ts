/** HU-070, HU-050 y HU-051: catálogo de planes, límites, consumo y sus avisos. */
import { randomUUID } from 'node:crypto';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import {
  Conflicto,
  ConflictoVersion,
  ErrorValidacion,
  RecursoNoEncontrado,
} from '../../../shared/errores';
import { type ConsultaPaginada, type Pagina, pagina } from '../../../shared/paginacion';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import { Planificador } from '../../../shared/tareas';
import { AccesosService } from '../../accesos';
import { type Accion, AuditoriaService, type Cambio, diferencias } from '../../auditoria';
import {
  ConsumoDeEmpresa,
  type Empresa,
  type Limites,
  type Modulo,
  RepositorioEmpresas,
} from '../../empresas';
import { NotificacionesService } from '../../notificaciones';
import { MEGABYTE, nivel } from '../domain/plan';
import { estadoDe, type EstadoSuscripcion } from '../domain/suscripcion';
import {
  type Consumo,
  type Plan,
  RepositorioPlanes,
  RepositorioSuscripciones,
} from './repositorio-plataforma';
import { diaEn } from './suscripciones.service';

/** HU-070 CA2: la foto se renueva antes de que cumpla una hora. */
const VIGENCIA_FOTO_MS = 55 * 60 * 1000;

export type DatosPlan = Pick<
  Plan,
  'nombre' | 'maxUsuarios' | 'maxAlmacenamientoMb' | 'modulos' | 'activo'
> &
  Partial<Pick<Plan, 'precio' | 'moneda' | 'meses'>>;

export interface ConsumoEmpresa {
  empresaId: string;
  nombre: string;
  estado: string;
  plan: string | null;
  maxUsuarios: number | null;
  maxAlmacenamientoMb: number | null;
  usuariosActivos: number;
  usuariosInvitados: number;
  almacenamientoBytes: number;
  modulos: Modulo[];
  corte: Date;
}

export interface MiPlan {
  suscripcion: { plan: string; inicio: string; fin: string; estado: EstadoSuscripcion } | null;
  limites: {
    maxUsuarios: number | null;
    maxAlmacenamientoMb: number | null;
    modulos: Modulo[];
  } | null;
  usuariosActivos: number;
  usuariosInvitados: number;
  almacenamientoBytes: number;
  modulos: Modulo[];
  avisos: { recurso: 'usuarios' | 'almacenamiento'; nivel: number }[];
  corte: Date;
}

@Injectable()
export class PlanesService implements OnModuleInit {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioPlanes,
    private readonly suscripciones: RepositorioSuscripciones,
    private readonly empresas: RepositorioEmpresas,
    private readonly consumo: ConsumoDeEmpresa,
    private readonly accesos: AccesosService,
    private readonly notificaciones: NotificacionesService,
    private readonly auditoria: AuditoriaService,
    private readonly planificador: Planificador,
  ) {}

  onModuleInit(): void {
    this.consumo.alObtenerLimites((trx) => this.limitesDe(trx));
    this.planificador.registrar({ nombre: 'consumo', ejecutar: () => this.actualizarVencidos() });
  }

  listar(): Promise<Plan[]> {
    return this.db.sinEmpresa((trx) => this.repositorio.listar(trx));
  }

  async crear(actorId: string, datos: DatosPlan, origen: OrigenPeticion): Promise<string> {
    const plan: Plan = { id: randomUUID(), ...this.revisar(datos), version: 1 };
    await this.db.sinEmpresa(async (trx) => {
      if (!(await this.repositorio.insertar(trx, plan, actorId))) throw duplicado();
      await this.auditar(trx, actorId, 'plan.creacion', plan.id, this.cambios({}, plan), origen);
    });
    return plan.id;
  }

  /** Los cambios de límites rigen para quienes ya lo contratan. */
  async editar(
    actorId: string,
    id: string,
    version: number,
    datos: DatosPlan,
    origen: OrigenPeticion,
  ): Promise<void> {
    const nuevo: Plan = { id, ...this.revisar(datos), version };
    await this.db.sinEmpresa(async (trx) => {
      const actual = await this.repositorio.buscar(trx, id);
      if (!actual) throw new RecursoNoEncontrado('plan', id);
      const resultado = await this.repositorio.actualizar(trx, nuevo, actorId, this.reloj.ahora());
      if (resultado === 'duplicado') throw duplicado();
      if (resultado === 'version') throw new ConflictoVersion();
      await this.auditar(
        trx,
        actorId,
        'plan.modificacion',
        id,
        this.cambios(actual, nuevo),
        origen,
      );
    });
  }

  /** HU-070: nunca devuelve una foto de más de una hora. */
  async consumos(consulta: ConsultaPaginada): Promise<Pagina<ConsumoEmpresa>> {
    const { elementos, total } = await this.db.comoPlataforma((trx) =>
      this.empresas.listar(trx, consulta),
    );
    const filas: ConsumoEmpresa[] = [];
    for (const empresa of elementos) {
      filas.push(
        await this.db.enEmpresa(empresa.id, async (trx) => {
          const foto = await this.vigente(trx, empresa);
          const limites = await this.limitesDe(trx);
          return {
            empresaId: empresa.id,
            nombre: empresa.nombreComercial,
            estado: empresa.estado,
            plan: limites?.plan ?? null,
            maxUsuarios: limites?.maxUsuarios ?? null,
            maxAlmacenamientoMb: enMb(limites?.maxBytes ?? null),
            usuariosActivos: foto.usuariosActivos,
            usuariosInvitados: foto.usuariosInvitados,
            almacenamientoBytes: foto.bytes,
            modulos: foto.modulos,
            corte: foto.corte,
          };
        }),
      );
    }
    return pagina(filas, total, consulta);
  }

  /** HU-051: lo ve la propia empresa, calculado en el momento. */
  miPlan(empresaId: string): Promise<MiPlan> {
    return this.db.enEmpresa(empresaId, async (trx) => {
      const empresa = await this.empresa(trx, empresaId);
      const hoy = diaEn(empresa.zonaHoraria, this.reloj.ahora());
      const vigente = (await this.suscripciones.deEmpresa(trx)).find(
        (s) => s.situacion !== 'Cancelada',
      );
      const limites = await this.limitesDe(trx);
      const { activos, invitados } = await this.consumo.usuarios(trx);
      const bytes = await this.consumo.bytes(trx);
      const avisos: MiPlan['avisos'] = [];
      const usuarios = nivel(activos + invitados, limites?.maxUsuarios ?? null);
      const almacenamiento = nivel(bytes, limites?.maxBytes ?? null);
      if (usuarios) avisos.push({ recurso: 'usuarios', nivel: usuarios });
      if (almacenamiento) avisos.push({ recurso: 'almacenamiento', nivel: almacenamiento });
      return {
        suscripcion: vigente
          ? {
              plan: vigente.plan,
              inicio: vigente.inicio,
              fin: vigente.fin,
              estado: estadoDe(vigente, hoy),
            }
          : null,
        limites: limites
          ? {
              maxUsuarios: limites.maxUsuarios,
              maxAlmacenamientoMb: enMb(limites.maxBytes),
              modulos: limites.modulos,
            }
          : null,
        usuariosActivos: activos,
        usuariosInvitados: invitados,
        almacenamientoBytes: bytes,
        modulos: empresa.modulos,
        avisos,
        corte: this.reloj.ahora(),
      };
    });
  }

  /** Renueva las fotos que van a cumplir una hora y avisa los umbrales cruzados. */
  async actualizarVencidos(): Promise<void> {
    const registradas = await this.db.comoPlataforma((trx) => this.empresas.ids(trx));
    const fotos = new Map(
      (await this.db.sinEmpresa((trx) => this.repositorio.consumos(trx))).map((c) => [
        c.empresaId,
        c.corte,
      ]),
    );
    const limite = this.reloj.ahora().getTime() - VIGENCIA_FOTO_MS;
    for (const { id, depuradaEn } of registradas) {
      const corte = fotos.get(id);
      if (depuradaEn || (corte && corte.getTime() > limite)) continue;
      await this.db.enEmpresa(id, async (trx) => {
        await this.fotografiar(trx, await this.empresa(trx, id));
      });
    }
  }

  private async vigente(trx: Transaccion, empresa: Empresa): Promise<Consumo> {
    const foto = await this.repositorio.consumo(trx, empresa.id);
    const limite = this.reloj.ahora().getTime() - VIGENCIA_FOTO_MS;
    return foto && foto.corte.getTime() > limite ? foto : this.fotografiar(trx, empresa);
  }

  private async fotografiar(trx: Transaccion, empresa: Empresa): Promise<Consumo> {
    const anterior = await this.repositorio.consumo(trx, empresa.id);
    const limites = await this.limitesDe(trx);
    const { activos, invitados } = await this.consumo.usuarios(trx);
    const bytes = await this.consumo.bytes(trx);
    const foto: Consumo = {
      empresaId: empresa.id,
      usuariosActivos: activos,
      usuariosInvitados: invitados,
      bytes,
      modulos: empresa.modulos,
      corte: this.reloj.ahora(),
      nivelUsuarios: nivel(activos + invitados, limites?.maxUsuarios ?? null),
      nivelAlmacenamiento: nivel(bytes, limites?.maxBytes ?? null),
    };
    // Una empresa suspendida no recibe avisos: se evalúan cuando vuelve (D-20).
    if (empresa.estado !== 'Activa') {
      foto.nivelUsuarios = anterior?.nivelUsuarios ?? 0;
      foto.nivelAlmacenamiento = anterior?.nivelAlmacenamiento ?? 0;
    } else if (limites) {
      if (foto.nivelUsuarios > (anterior?.nivelUsuarios ?? 0)) {
        await this.avisar(trx, empresa.id, limites, 'usuarios', foto.nivelUsuarios);
      }
      if (foto.nivelAlmacenamiento > (anterior?.nivelAlmacenamiento ?? 0)) {
        await this.avisar(trx, empresa.id, limites, 'almacenamiento', foto.nivelAlmacenamiento);
      }
    }
    await this.repositorio.guardarConsumo(trx, foto);
    return foto;
  }

  private async avisar(
    trx: Transaccion,
    empresaId: string,
    limites: Limites,
    recurso: string,
    alcanzado: number,
  ): Promise<void> {
    await this.notificaciones.notificar(trx, {
      empresaId,
      destinatarios: await this.accesos.administradores(trx),
      tipo: 'consumo_plan',
      claveEvento: `consumo:${recurso}:${alcanzado}:${this.reloj.ahora().getTime()}`,
      titulo: `El consumo de ${recurso} llegó al ${alcanzado} % del plan`,
      enlace: '/mi-plan',
      correo: {
        codigo: limites.plan,
        tipoSolicitud: 'Consumo del plan',
        estado: `${alcanzado} % de ${recurso}`,
      },
    });
  }

  /** Los del plan del catálogo de la suscripción sin cancelar. */
  private async limitesDe(trx: Transaccion): Promise<Limites | null> {
    const vigente = (await this.suscripciones.deEmpresa(trx)).find(
      (s) => s.situacion !== 'Cancelada',
    );
    if (!vigente?.planId) return null;
    const plan = await this.repositorio.buscar(trx, vigente.planId);
    if (!plan) return null;
    return {
      plan: plan.nombre,
      maxUsuarios: plan.maxUsuarios,
      maxBytes: plan.maxAlmacenamientoMb === null ? null : plan.maxAlmacenamientoMb * MEGABYTE,
      modulos: plan.modulos,
    };
  }

  private revisar(datos: DatosPlan): Omit<Plan, 'id' | 'version'> {
    if (!datos.modulos.includes('configuracion')) {
      throw new ErrorValidacion('Todo plan incluye el módulo de configuración.', 'modulos');
    }
    const precio = datos.precio ?? null;
    const moneda = datos.moneda ?? null;
    if ((precio === null) !== (moneda === null)) {
      throw new ErrorValidacion('El precio y la moneda se indican juntos.', 'precio');
    }
    return { ...datos, precio, moneda, meses: datos.meses ?? 12 };
  }

  private cambios(antes: Partial<Plan>, despues: Plan): Cambio[] {
    return diferencias<Plan>(antes, despues, [
      'nombre',
      'maxUsuarios',
      'maxAlmacenamientoMb',
      'modulos',
      'activo',
      'precio',
      'moneda',
      'meses',
    ]);
  }

  private async empresa(trx: Transaccion, id: string): Promise<Empresa> {
    const empresa = await this.empresas.detalle(trx, id);
    if (!empresa) throw new RecursoNoEncontrado('empresa', id);
    return empresa;
  }

  private auditar(
    trx: Transaccion,
    actorId: string,
    accion: Accion,
    id: string,
    cambios: Cambio[],
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.auditoria.registrar(
      trx,
      null,
      { usuarioId: actorId, accion, entidad: 'plan', entidadId: id, resultado: 'exito', cambios },
      origen,
    );
  }
}

const enMb = (bytes: number | null): number | null => (bytes === null ? null : bytes / MEGABYTE);

const duplicado = () =>
  new Conflicto('PLAN_DUPLICADO', 'Ya existe un plan con ese nombre.', 'nombre');
