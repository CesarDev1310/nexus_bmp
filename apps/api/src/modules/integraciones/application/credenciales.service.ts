/** HU-048: crear, rotar y revocar credenciales; HU-068 CA2: con qué puede actuar cada una. */
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import {
  AccesoDenegado,
  Conflicto,
  ErrorApi,
  ErrorValidacion,
  NoAutenticado,
  RecursoNoEncontrado,
} from '../../../shared/errores';
import { diaEn, sumarDias } from '../../../shared/fechas';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import { AccesosService, type ContextoAcceso } from '../../accesos';
import { type Accion, AuditoriaService, type Detalle } from '../../auditoria';
import { type Empresa, type Modulo, RepositorioEmpresas } from '../../empresas';
import {
  type AlcanceApi,
  empresaDeClave,
  type EstadoCredencial,
  estadoDe,
  huella,
  nuevaClave,
  VIGENCIA_MAXIMA_DIAS,
} from '../domain/credencial';
import { type Credencial, RepositorioIntegraciones } from './repositorio';

export interface DatosCredencial {
  nombre: string;
  alcances: AlcanceApi[];
  limiteMinuto: number;
  venceEl: string;
}

export type VistaCredencial = Credencial & { estado: EstadoCredencial };

/** Lo que se sabe de quien llama antes de decidir si puede. */
export interface Identificada {
  empresaId: string;
  credencial: Credencial;
}

const invalida = () =>
  new NoAutenticado('CREDENCIAL_INVALIDA', 'La credencial no es válida o ya no está vigente.');

@Injectable()
export class CredencialesService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioIntegraciones,
    private readonly empresas: RepositorioEmpresas,
    private readonly accesos: AccesosService,
    private readonly auditoria: AuditoriaService,
  ) {}

  listar(empresaId: string): Promise<VistaCredencial[]> {
    return this.db.enEmpresa(empresaId, async (trx) => {
      const hoy = await this.hoy(trx, empresaId);
      return (await this.repositorio.credenciales(trx)).map((c) => ({
        ...c,
        estado: estadoDe(c, hoy),
      }));
    });
  }

  /** CA1: la clave solo vuelve en esta respuesta. */
  crear(
    acceso: ContextoAcceso,
    datos: DatosCredencial,
    origen: OrigenPeticion,
  ): Promise<{ id: string; clave: string }> {
    const { empresaId, usuarioId } = acceso;
    return this.db.enEmpresa(empresaId, async (trx) => {
      const hoy = await this.hoy(trx, empresaId);
      if (datos.venceEl < hoy || datos.venceEl > sumarDias(hoy, VIGENCIA_MAXIMA_DIAS)) {
        throw new ErrorValidacion('Elija una fecha dentro del próximo año.', 'venceEl');
      }
      this.exigirAlcances(acceso, datos.alcances);
      const { clave, huella: guardada, terminacion } = nuevaClave(empresaId);
      const credencial: Credencial = {
        ...datos,
        id: randomUUID(),
        terminacion,
        creadaPor: usuarioId,
        fechaCreacion: this.reloj.ahora(),
        rotadaEn: null,
        revocadaEn: null,
        ultimoUso: null,
      };
      if (!(await this.repositorio.insertarCredencial(trx, empresaId, credencial, guardada))) {
        throw new Conflicto('NOMBRE_EN_USO', 'Ya hay una credencial con ese nombre.', 'nombre');
      }
      await this.auditar(trx, acceso, 'credencial.creacion', credencial.id, origen, {
        nombre: datos.nombre,
        alcances: datos.alcances.join(', '),
        venceEl: datos.venceEl,
      });
      return { id: credencial.id, clave };
    });
  }

  /** CA2: la anterior deja de valer en el mismo momento. */
  rotar(acceso: ContextoAcceso, id: string, origen: OrigenPeticion): Promise<{ clave: string }> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const credencial = await this.vigente(trx, id);
      this.exigirAlcances(acceso, credencial.alcances);
      const nueva = nuevaClave(acceso.empresaId);
      await this.repositorio.rotar(trx, id, nueva.huella, nueva.terminacion, this.reloj.ahora());
      await this.auditar(trx, acceso, 'credencial.rotacion', id, origen, {
        nombre: credencial.nombre,
      });
      return { clave: nueva.clave };
    });
  }

  revocar(acceso: ContextoAcceso, id: string, origen: OrigenPeticion): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const credencial = await this.vigente(trx, id);
      await this.repositorio.revocar(trx, id, acceso.usuarioId, this.reloj.ahora());
      await this.auditar(trx, acceso, 'credencial.revocacion', id, origen, {
        nombre: credencial.nombre,
      });
    });
  }

  /** A quién pertenece la clave. Todavía no dice si puede hacer algo. */
  async identificar(clave: string): Promise<Identificada> {
    const empresaId = empresaDeClave(clave);
    const credencial = empresaId
      ? await this.db.enEmpresa(empresaId, (trx) => this.repositorio.porHuella(trx, huella(clave)))
      : null;
    if (!empresaId || !credencial) throw invalida();
    return { empresaId, credencial };
  }

  /**
   * Actúa en nombre de quien la creó, solo con el alcance concedido y mientras esa persona
   * conserve el permiso en toda la empresa.
   */
  autorizar({ empresaId, credencial }: Identificada, alcance: AlcanceApi): Promise<ContextoAcceso> {
    return this.db.enEmpresa(empresaId, async (trx) => {
      const empresa = await this.empresa(trx, empresaId);
      const hoy = diaEn(empresa.zonaHoraria, this.reloj.ahora());
      if (estadoDe(credencial, hoy) !== 'Activa') throw invalida();
      if (empresa.estado !== 'Activa') {
        throw new ErrorApi(403, 'EMPRESA_SUSPENDIDA', 'La empresa no está activa.');
      }
      const modulo = alcance.split('.')[0] as Modulo;
      const usuarioId = credencial.creadaPor;
      const efectivos = await this.accesos.efectivos(trx, usuarioId);
      if (
        !credencial.alcances.includes(alcance) ||
        !empresa.modulos.includes(modulo) ||
        !(await this.accesos.esElegible(trx, usuarioId)) ||
        efectivos.permisos.get(alcance) !== 'empresa'
      ) {
        throw new AccesoDenegado(modulo);
      }
      await this.repositorio.usada(trx, credencial.id, this.reloj.ahora());
      return {
        usuarioId,
        empresaId,
        alcance: 'empresa',
        efectivos: {
          permisos: new Map([[alcance, 'empresa']]),
          especiales: new Set(),
          auditorPuro: false,
        },
        modulos: empresa.modulos,
      };
    });
  }

  /** Nadie concede por una credencial más de lo que puede hacer. */
  private exigirAlcances(acceso: ContextoAcceso, alcances: AlcanceApi[]): void {
    for (const alcance of alcances) {
      const modulo = alcance.split('.')[0] as Modulo;
      if (
        !acceso.modulos.includes(modulo) ||
        acceso.efectivos.permisos.get(alcance) !== 'empresa'
      ) {
        throw new ErrorValidacion(`No puede conceder el alcance ${alcance}.`, 'alcances');
      }
    }
  }

  private async vigente(trx: Transaccion, id: string): Promise<Credencial> {
    const credencial = await this.repositorio.credencial(trx, id, true);
    if (!credencial) throw new RecursoNoEncontrado('credencial', id);
    if (credencial.revocadaEn) {
      throw new Conflicto('ESTADO_NO_PERMITE', 'La credencial ya fue revocada.');
    }
    return credencial;
  }

  private async empresa(trx: Transaccion, empresaId: string): Promise<Empresa> {
    const empresa = await this.empresas.detalle(trx, empresaId);
    if (!empresa) throw invalida();
    return empresa;
  }

  private async hoy(trx: Transaccion, empresaId: string): Promise<string> {
    return diaEn((await this.empresa(trx, empresaId)).zonaHoraria, this.reloj.ahora());
  }

  private auditar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    accion: Accion,
    id: string,
    origen: OrigenPeticion,
    detalle: Detalle,
  ): Promise<void> {
    return this.auditoria.registrar(
      trx,
      acceso.empresaId,
      {
        usuarioId: acceso.usuarioId,
        accion,
        entidad: 'credencial',
        entidadId: id,
        resultado: 'exito',
        detalle,
      },
      origen,
    );
  }
}
