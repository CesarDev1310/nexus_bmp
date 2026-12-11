import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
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
import { AccesosService } from '../../accesos';
import {
  type Accion,
  AuditoriaService,
  type Cambio,
  type Detalle,
  diferencias,
} from '../../auditoria';
import {
  ConsumoDeEmpresa,
  datoInvalido,
  type DatosEmpresa,
  type Empresa,
  type EstadoEmpresa,
  type Modulo,
  MODULOS,
  ProcesosDeEmpresa,
  RepositorioEmpresas,
  transicionPermitida,
} from '../../empresas';
import { CuentasService } from '../../identidad';
import { type Usuario, UsuariosService } from '../../organizacion';

export interface EstadoModulo {
  modulo: Modulo;
  habilitado: boolean;
  procesosAbiertos: number;
}

export interface NuevoAdministrador {
  nombres: string;
  apellidos: string;
  correo: string;
}

const identificadorEnUso = () =>
  new Conflicto(
    'IDENTIFICADOR_EN_USO',
    'Ya existe una empresa con ese identificador tributario en el país.',
    'identificadorTributario',
  );

const depurada = () =>
  new Conflicto(
    'EMPRESA_DEPURADA',
    'Los datos de esta empresa ya se depuraron al vencer su retención.',
  );

function exigirDatosValidos(datos: DatosEmpresa): void {
  const invalido = datoInvalido(datos);
  if (invalido) throw new ErrorValidacion(invalido.mensaje, invalido.campo);
}

/** Operaciones del Superadministrador sobre las empresas (HU-003, 004, 006 y 054). */
@Injectable()
export class PlataformaService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly empresas: RepositorioEmpresas,
    private readonly procesos: ProcesosDeEmpresa,
    private readonly accesos: AccesosService,
    private readonly usuarios: UsuariosService,
    private readonly cuentas: CuentasService,
    private readonly auditoria: AuditoriaService,
    private readonly consumo: ConsumoDeEmpresa,
  ) {}

  async listar(consulta: ConsultaPaginada): Promise<Pagina<Empresa>> {
    const { elementos, total } = await this.db.comoPlataforma((trx) =>
      this.empresas.listar(trx, consulta),
    );
    return pagina(elementos, total, consulta);
  }

  detalle(id: string): Promise<Empresa> {
    return this.db.enEmpresa(id, (trx) => this.buscar(trx, id));
  }

  async registrar(actorId: string, datos: DatosEmpresa, origen: OrigenPeticion): Promise<string> {
    exigirDatosValidos(datos);
    const id = randomUUID();
    await this.db.enEmpresa(id, async (trx) => {
      if (!(await this.empresas.crear(trx, id, datos, actorId))) throw identificadorEnUso();
      await this.accesos.crearPredefinidos(trx, id);
      await this.auditar(trx, id, actorId, 'empresa.creacion', origen);
    });
    return id;
  }

  async modificar(
    actorId: string,
    id: string,
    version: number,
    datos: DatosEmpresa,
    origen: OrigenPeticion,
  ): Promise<void> {
    exigirDatosValidos(datos);
    await this.db.enEmpresa(id, async (trx) => {
      const actual = await this.buscar(trx, id, true);
      if (datos.moneda !== actual.moneda && (await this.procesos.hayImportes(trx))) {
        throw new Conflicto(
          'MONEDA_CON_OPERACIONES',
          'La moneda base no puede cambiarse: ya hay operaciones con importes.',
          'moneda',
        );
      }
      if (actual.depuradaEn) throw depurada();
      // HU-080 CA4: cambiar a quién se entregan los datos detiene las entregas por 72 h.
      const otroContacto =
        datos.correoContacto !== actual.correoContacto ||
        datos.telefonoContacto !== actual.telefonoContacto;
      const resultado = await this.empresas.actualizar(
        trx,
        id,
        version,
        { ...datos, contactoCambiadoEn: otroContacto ? this.reloj.ahora() : undefined },
        actorId,
        this.reloj.ahora(),
      );
      if (resultado === 'version') throw new ConflictoVersion();
      if (resultado === 'duplicado') throw identificadorEnUso();
      const cambios = diferencias<DatosEmpresa>(
        actual,
        datos,
        Object.keys(datos) as (keyof DatosEmpresa)[],
      );
      await this.auditar(trx, id, actorId, 'empresa.modificacion', origen, undefined, cambios);
    });
  }

  /** HU-004: transiciones de la sección 4.2. No se elimina ningún dato. */
  async cambiarEstado(
    actorId: string,
    id: string,
    estado: EstadoEmpresa,
    motivo: string,
    origen: OrigenPeticion,
  ): Promise<void> {
    await this.db.enEmpresa(id, (trx) =>
      this.cambiarEstadoEn(trx, actorId, id, estado, motivo, origen),
    );
  }

  /** La misma transición dentro de una transacción de la empresa (HU-071: suspender por falta de pago). */
  async cambiarEstadoEn(
    trx: Transaccion,
    actorId: string,
    id: string,
    estado: EstadoEmpresa,
    motivo: string,
    origen: OrigenPeticion,
  ): Promise<void> {
    const actual = await this.buscar(trx, id, true);
    if (!transicionPermitida(actual.estado, estado)) {
      throw new Conflicto(
        'TRANSICION_INVALIDA',
        `Una empresa ${actual.estado} no puede pasar a ${estado}.`,
      );
    }
    if (actual.depuradaEn) throw depurada();
    const ahora = this.reloj.ahora();
    const pausadaDesde = estado === 'Activa' ? null : (actual.pausadaDesde ?? ahora);
    await this.empresas.actualizar(
      trx,
      id,
      actual.version,
      { estado, pausadaDesde, desactivadaEn: estado === 'Desactivada' ? ahora : null },
      actorId,
      ahora,
    );
    if (estado !== 'Activa') {
      await this.cuentas.revocarSesionesEmpresa(trx, `empresa_${estado.toLowerCase()}`);
    } else if (actual.pausadaDesde) {
      await this.procesos.reanudar(trx, actual.pausadaDesde, ahora);
    }
    await this.auditar(
      trx,
      id,
      actorId,
      'empresa.estado',
      origen,
      { desde: actual.estado, hacia: estado, motivo },
      diferencias({ estado: actual.estado }, { estado }, ['estado']),
    );
  }

  /** HU-006 CA3: incluye los procesos abiertos para avisar antes de deshabilitar. */
  modulos(id: string): Promise<EstadoModulo[]> {
    return this.db.enEmpresa(id, async (trx) => {
      const empresa = await this.buscar(trx, id);
      const resultado: EstadoModulo[] = [];
      for (const modulo of MODULOS) {
        resultado.push({
          modulo,
          habilitado: empresa.modulos.includes(modulo),
          procesosAbiertos: await this.procesos.abiertos(trx, modulo),
        });
      }
      return resultado;
    });
  }

  async cambiarModulos(
    actorId: string,
    id: string,
    modulos: Modulo[],
    origen: OrigenPeticion,
  ): Promise<void> {
    if (!modulos.includes('configuracion')) {
      throw new ErrorValidacion('El módulo de configuración no se deshabilita.', 'modulos');
    }
    await this.db.enEmpresa(id, async (trx) => {
      const actual = await this.buscar(trx, id, true);
      const ordenados = MODULOS.filter((m) => modulos.includes(m));
      await this.consumo.exigirModulos(
        trx,
        ordenados.filter((m) => !actual.modulos.includes(m)),
      );
      await this.empresas.actualizar(
        trx,
        id,
        actual.version,
        { modulos: ordenados },
        actorId,
        this.reloj.ahora(),
      );
      await this.auditar(
        trx,
        id,
        actorId,
        'empresa.modulos',
        origen,
        {
          habilitados: ordenados.filter((m) => !actual.modulos.includes(m)),
          deshabilitados: actual.modulos.filter((m) => !ordenados.includes(m)),
        },
        diferencias({ modulos: actual.modulos }, { modulos: ordenados }, ['modulos']),
      );
    });
  }

  administradores(id: string): Promise<Usuario[]> {
    return this.db.enEmpresa(id, async (trx) => {
      await this.buscar(trx, id);
      return this.usuarios.vistas(trx, await this.accesos.administradores(trx));
    });
  }

  /**
   * HU-054: solo mientras la empresa no tenga un administrador activo. Después, sus usuarios
   * los gestiona la propia empresa.
   */
  invitarAdministrador(
    actorId: string,
    id: string,
    datos: NuevoAdministrador,
    origen: OrigenPeticion,
  ): Promise<string> {
    return this.db.enEmpresa(id, async (trx) => {
      const empresa = await this.buscar(trx, id, true);
      if (empresa.estado === 'Desactivada') {
        throw new Conflicto('EMPRESA_DESACTIVADA', 'La empresa está desactivada.');
      }
      const estados = await this.cuentas.estados(trx);
      const activos = (await this.accesos.administradores(trx)).filter(
        (u) => estados.get(u)?.estado === 'Activo',
      );
      if (activos.length > 0) {
        throw new Conflicto(
          'YA_TIENE_ADMINISTRADOR',
          'La empresa ya tiene un administrador activo; sus usuarios los gestiona ella.',
        );
      }
      const rol = await this.accesos.rolPorClave(trx, 'administrador');
      return this.usuarios.crear(
        trx,
        id,
        actorId,
        { ...datos, areaId: null, cargoId: null, rolIds: [rol] },
        origen,
      );
    });
  }

  reenviarInvitacion(
    actorId: string,
    id: string,
    usuarioId: string,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(id, async (trx) => {
      const cuenta = await this.administrador(trx, usuarioId);
      if (cuenta.estado !== 'Invitado') {
        throw new Conflicto('TRANSICION_INVALIDA', 'La invitación ya no está pendiente.');
      }
      await this.cuentas.enviarInvitacion(trx, { empresaId: id, usuarioId, correo: cuenta.correo });
      await this.auditoria.registrar(
        trx,
        id,
        {
          usuarioId: actorId,
          accion: 'usuario.invitacion',
          entidad: 'usuario',
          entidadId: usuarioId,
          resultado: 'exito',
        },
        origen,
      );
    });
  }

  /** HU-053 CA5. */
  restablecerSegundoFactor(
    actorId: string,
    id: string,
    usuarioId: string,
    motivo: string,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(id, async (trx) => {
      await this.administrador(trx, usuarioId);
      await this.cuentas.restablecerSegundoFactor(
        trx,
        { usuarioId, empresaId: id },
        actorId,
        motivo,
        origen,
      );
    });
  }

  private async administrador(trx: Transaccion, usuarioId: string) {
    const cuenta = (await this.accesos.administradores(trx)).includes(usuarioId)
      ? (await this.cuentas.estados(trx)).get(usuarioId)
      : undefined;
    if (!cuenta) throw new RecursoNoEncontrado('usuario', usuarioId);
    return cuenta;
  }

  private async buscar(trx: Transaccion, id: string, bloquear = false): Promise<Empresa> {
    const empresa = await this.empresas.detalle(trx, id, bloquear);
    if (!empresa) throw new RecursoNoEncontrado('empresa', id);
    return empresa;
  }

  private auditar(
    trx: Transaccion,
    id: string,
    actorId: string,
    accion: Accion,
    origen: OrigenPeticion,
    detalle?: Detalle,
    cambios?: Cambio[],
  ): Promise<void> {
    return this.auditoria.registrar(
      trx,
      id,
      {
        usuarioId: actorId,
        accion,
        entidad: 'empresa',
        entidadId: id,
        resultado: 'exito',
        detalle,
        cambios,
      },
      origen,
    );
  }
}
