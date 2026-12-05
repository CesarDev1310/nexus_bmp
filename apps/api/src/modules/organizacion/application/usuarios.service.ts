import { randomUUID } from 'node:crypto';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import {
  AccesoDenegado,
  Conflicto,
  ConflictoVersion,
  ErrorValidacion,
  RecursoNoEncontrado,
} from '../../../shared/errores';
import {
  type ConsultaPaginada,
  desplazamiento,
  type Pagina,
  pagina,
} from '../../../shared/paginacion';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import { AccesosService, type ContextoAcceso, type RolBase } from '../../accesos';
import {
  type Accion,
  AuditoriaService,
  type Cambio,
  type Detalle,
  diferencias,
} from '../../auditoria';
import { ConsumoDeEmpresa, RepositorioEmpresas } from '../../empresas';
import { CuentasService, type EstadoAcceso } from '../../identidad';
import { ProcesosDeOrganizacion } from './procesos';
import {
  type AlertaOrganizacion,
  type DatosPersona,
  type Persona,
  RepositorioOrganizacion,
} from './repositorio-organizacion';

export type EstadoUsuario = EstadoAcceso['estado'];

export interface Usuario {
  id: string;
  nombres: string;
  apellidos: string;
  correo: string;
  estado: EstadoUsuario;
  bloqueadoTemporalmente: boolean;
  areaId: string | null;
  cargoId: string | null;
  roles: { id: string; nombre: string; clave: string | null }[];
  mfaActivo: boolean;
  anonimizado: boolean;
  version: number;
}

export interface Invitacion extends DatosPersona {
  correo: string;
  rolIds: string[];
}

/** Baja o bloqueo; `urgente` permite seguir sin reemplazar responsabilidades (HU-008 CA5). */
export interface Inhabilitacion {
  urgente?: boolean;
  motivo?: string;
}

const transicionInvalida = () =>
  new Conflicto('TRANSICION_INVALIDA', 'El estado actual del usuario no permite esta acción.');

const anonimizado = () =>
  new Conflicto('USUARIO_ANONIMIZADO', 'Los datos de este usuario ya se suprimieron.');

const sobreSiMismo = (mensaje: string) => new Conflicto('ACCION_SOBRE_SI_MISMO', mensaje);

interface Objetivo {
  persona: Persona;
  cuenta: EstadoAcceso;
}

/** HU-008 y HU-010: usuarios de la empresa. */
@Injectable()
export class UsuariosService implements OnModuleInit {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioOrganizacion,
    private readonly cuentas: CuentasService,
    private readonly accesos: AccesosService,
    private readonly empresas: RepositorioEmpresas,
    private readonly procesos: ProcesosDeOrganizacion,
    private readonly auditoria: AuditoriaService,
    private readonly consumo: ConsumoDeEmpresa,
  ) {}

  /** HU-070: un bloqueado sigue ocupando su lugar en el plan. */
  onModuleInit(): void {
    this.consumo.alContarUsuarios(async (trx) => {
      const estados = [...(await this.cuentas.estados(trx)).values()].map((c) => c.estado);
      return {
        activos: estados.filter((e) => e === 'Activo' || e === 'Bloqueado').length,
        invitados: estados.filter((e) => e === 'Invitado').length,
      };
    });
  }

  /** La empresa tiene pocos cientos de usuarios (D-17): se filtra y pagina en memoria. */
  async listar(
    acceso: ContextoAcceso,
    consulta: ConsultaPaginada,
    estado?: EstadoUsuario,
  ): Promise<Pagina<Usuario>> {
    const todos = await this.db.enEmpresa(acceso.empresaId, (trx) => this.vistas(trx));
    const texto = consulta.buscar?.toLocaleLowerCase('es');
    const filtrados = todos.filter(
      (u) =>
        (!estado || u.estado === estado) &&
        (!texto ||
          `${u.nombres} ${u.apellidos} ${u.correo}`.toLocaleLowerCase('es').includes(texto)),
    );
    const inicio = desplazamiento(consulta);
    return pagina(filtrados.slice(inicio, inicio + consulta.tamano), filtrados.length, consulta);
  }

  async detalle(acceso: ContextoAcceso, id: string): Promise<Usuario> {
    const [usuario] = await this.db.enEmpresa(acceso.empresaId, (trx) => this.vistas(trx, [id]));
    if (!usuario) throw new RecursoNoEncontrado('usuario', id);
    return usuario;
  }

  invitar(acceso: ContextoAcceso, datos: Invitacion, origen: OrigenPeticion): Promise<string> {
    return this.db.enEmpresa(acceso.empresaId, (trx) =>
      this.crear(trx, acceso.empresaId, acceso.usuarioId, datos, origen),
    );
  }

  /** Alta dentro de la transacción de quien llama; la usa también el alta de administradores. */
  async crear(
    trx: Transaccion,
    empresaId: string,
    actorId: string,
    datos: Invitacion,
    origen: OrigenPeticion,
  ): Promise<string> {
    await this.consumo.exigirUsuario(trx);
    await this.exigirUbicacion(trx, datos);
    const id = randomUUID();
    await this.repositorio.insertarPersona(trx, empresaId, id, datos, actorId);
    await this.cuentas.invitar(trx, { empresaId, usuarioId: id, correo: datos.correo });
    const roles = await this.accesos.asignar(trx, empresaId, id, datos.rolIds);
    await this.auditar(trx, { empresaId, usuarioId: actorId }, 'usuario.invitacion', id, origen, {
      roles: roles.map((r) => r.nombre),
    });
    return id;
  }

  editar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    datos: DatosPersona,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const { persona } = await this.objetivo(trx, id);
      if (persona.anonimizadoEn) throw anonimizado();
      await this.exigirUbicacion(trx, datos, persona);
      const guardado = await this.repositorio.actualizarPersona(
        trx,
        id,
        version,
        datos,
        acceso.usuarioId,
        this.reloj.ahora(),
      );
      if (!guardado) throw new ConflictoVersion();
      if (datos.areaId !== persona.areaId) await this.procesos.usuarioCambiado(trx, id);
      const cambios = diferencias(
        await this.legible(trx, persona),
        await this.legible(trx, datos),
        ['nombres', 'apellidos', 'area', 'cargo'],
      );
      await this.auditar(trx, acceso, 'usuario.modificacion', id, origen, undefined, cambios);
    });
  }

  /** Nadie cambia sus propios roles (HU-009 CA5). */
  cambiarRoles(
    acceso: ContextoAcceso,
    id: string,
    rolIds: string[],
    origen: OrigenPeticion,
  ): Promise<void> {
    if (id === acceso.usuarioId) throw new AccesoDenegado('usuario', id);
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      await this.objetivo(trx, id);
      const antes = (await this.accesos.rolesDe(trx, id)).map((r) => r.nombre).sort();
      const roles = await this.accesos.asignar(trx, acceso.empresaId, id, rolIds);
      await this.procesos.usuarioCambiado(trx, id);
      const despues = roles.map((r) => r.nombre).sort();
      await this.auditar(
        trx,
        acceso,
        'usuario.modificacion',
        id,
        origen,
        { roles: despues },
        diferencias({ roles: antes }, { roles: despues }, ['roles']),
      );
    });
  }

  reenviarInvitacion(acceso: ContextoAcceso, id: string, origen: OrigenPeticion): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const { cuenta } = await this.objetivo(trx, id);
      if (cuenta.estado !== 'Invitado') throw transicionInvalida();
      await this.cuentas.enviarInvitacion(trx, {
        empresaId: acceso.empresaId,
        usuarioId: id,
        correo: cuenta.correo,
      });
      await this.auditar(trx, acceso, 'usuario.invitacion', id, origen);
    });
  }

  anularInvitacion(acceso: ContextoAcceso, id: string, origen: OrigenPeticion): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const { cuenta } = await this.objetivo(trx, id);
      if (cuenta.estado !== 'Invitado') throw transicionInvalida();
      await this.cuentas.cambiarEstado(trx, id, 'Inactivo');
      await this.auditarEstado(trx, acceso, id, cuenta.estado, 'Inactivo', origen);
    });
  }

  async pendientes(acceso: ContextoAcceso, id: string): Promise<string[]> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      await this.objetivo(trx, id);
      return this.pendientesDe(trx, acceso.empresaId, id);
    });
  }

  desactivar(
    acceso: ContextoAcceso,
    id: string,
    datos: Inhabilitacion,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.inhabilitar(acceso, id, 'Inactivo', ['Activo', 'Bloqueado'], datos, origen);
  }

  /** HU-010 CA2 y CA7. */
  bloquear(
    acceso: ContextoAcceso,
    id: string,
    datos: Inhabilitacion,
    origen: OrigenPeticion,
  ): Promise<void> {
    if (id === acceso.usuarioId) throw sobreSiMismo('No puede bloquearse a sí mismo.');
    return this.inhabilitar(acceso, id, 'Bloqueado', ['Activo'], datos, origen);
  }

  /** Levanta el bloqueo manual o el temporal por intentos fallidos. */
  desbloquear(acceso: ContextoAcceso, id: string, origen: OrigenPeticion): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const { cuenta } = await this.objetivo(trx, id);
      if (cuenta.estado !== 'Bloqueado' && !this.bloqueadoTemporalmente(cuenta)) {
        throw transicionInvalida();
      }
      await this.cuentas.cambiarEstado(trx, id, 'Activo');
      const antes = cuenta.estado === 'Bloqueado' ? 'Bloqueado' : 'Bloqueado temporal';
      await this.auditarEstado(trx, acceso, id, antes, 'Activo', origen);
    });
  }

  /** Sin contraseña vuelve a Invitado y recibe otra invitación (sección 4.2). */
  reactivar(acceso: ContextoAcceso, id: string, origen: OrigenPeticion): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const { persona, cuenta } = await this.objetivo(trx, id);
      if (persona.anonimizadoEn) throw anonimizado();
      if (cuenta.estado !== 'Inactivo') throw transicionInvalida();
      await this.consumo.exigirUsuario(trx);
      const estado = cuenta.tienePassword ? 'Activo' : 'Invitado';
      // Las sesiones anteriores ya se revocaron al desactivar; se repite por si acaso.
      await this.cuentas.revocarSesiones(trx, id, 'reactivacion');
      await this.cuentas.cambiarEstado(trx, id, estado);
      if (estado === 'Invitado') {
        await this.cuentas.enviarInvitacion(trx, {
          empresaId: acceso.empresaId,
          usuarioId: id,
          correo: cuenta.correo,
        });
      }
      await this.procesos.usuarioCambiado(trx, id);
      await this.auditarEstado(trx, acceso, id, 'Inactivo', estado, origen);
    });
  }

  /** HU-010 CA1: cierra las sesiones; la persona puede volver a ingresar. */
  revocarSesiones(acceso: ContextoAcceso, id: string, origen: OrigenPeticion): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      await this.objetivo(trx, id);
      await this.cuentas.revocarSesiones(trx, id, 'administrador');
      await this.auditar(trx, acceso, 'sesion.revocacion', id, origen);
    });
  }

  /** HU-053 CA4. */
  restablecerSegundoFactor(
    acceso: ContextoAcceso,
    id: string,
    motivo: string,
    origen: OrigenPeticion,
  ): Promise<void> {
    if (id === acceso.usuarioId) {
      throw sobreSiMismo('Otro administrador debe restablecer su segundo factor.');
    }
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      await this.objetivo(trx, id);
      await this.cuentas.restablecerSegundoFactor(
        trx,
        { usuarioId: id, empresaId: acceso.empresaId },
        acceso.usuarioId,
        motivo,
        origen,
      );
    });
  }

  alertas(acceso: ContextoAcceso): Promise<AlertaOrganizacion[]> {
    return this.db.enEmpresa(acceso.empresaId, (trx) => this.repositorio.alertas(trx));
  }

  resolverAlerta(acceso: ContextoAcceso, id: string): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      if (!(await this.repositorio.resolverAlerta(trx, id, acceso.usuarioId, this.reloj.ahora()))) {
        throw new RecursoNoEncontrado('alerta', id);
      }
    });
  }

  /**
   * HU-073 CA2: suprime lo que identifica a la persona sin borrar su registro, así las
   * referencias siguen en pie (D-19, D-21). Solo sobre un usuario ya desactivado.
   */
  async anonimizar(trx: Transaccion, id: string): Promise<{ correo: string }> {
    const { persona, cuenta } = await this.objetivo(trx, id);
    if (persona.anonimizadoEn) throw anonimizado();
    if (cuenta.estado !== 'Inactivo') {
      throw new Conflicto('USUARIO_ACTIVO', 'Desactive al usuario antes de suprimir sus datos.');
    }
    await this.repositorio.anonimizarPersona(trx, id, this.reloj.ahora());
    await this.cuentas.anonimizar(trx, id);
    return { correo: cuenta.correo };
  }

  async vistas(trx: Transaccion, ids?: string[]): Promise<Usuario[]> {
    const personas = await this.repositorio.personas(trx, ids);
    const cuentas = await this.cuentas.estados(trx);
    const roles = await this.accesos.asignaciones(trx);
    return personas.flatMap((p) => {
      const cuenta = cuentas.get(p.id);
      if (!cuenta) return [];
      return {
        id: p.id,
        nombres: p.nombres,
        apellidos: p.apellidos,
        correo: cuenta.correo,
        estado: cuenta.estado,
        bloqueadoTemporalmente: this.bloqueadoTemporalmente(cuenta),
        areaId: p.areaId,
        cargoId: p.cargoId,
        roles: (roles.get(p.id) ?? []).map((r: RolBase) => ({
          id: r.id,
          nombre: r.nombre,
          clave: r.clave,
        })),
        mfaActivo: cuenta.mfaActivo,
        anonimizado: p.anonimizadoEn !== null,
        version: p.version,
      };
    });
  }

  private bloqueadoTemporalmente(cuenta: EstadoAcceso): boolean {
    return (
      cuenta.estado === 'Activo' &&
      cuenta.bloqueadoHasta !== null &&
      this.reloj.ahora() < cuenta.bloqueadoHasta
    );
  }

  private async objetivo(trx: Transaccion, id: string): Promise<Objetivo> {
    const persona = await this.repositorio.persona(trx, id);
    const cuenta = (await this.cuentas.estados(trx)).get(id);
    if (!persona || !cuenta) throw new RecursoNoEncontrado('usuario', id);
    return { persona, cuenta };
  }

  private async pendientesDe(trx: Transaccion, empresaId: string, id: string): Promise<string[]> {
    const jefaturas = (await this.repositorio.areas(trx))
      .filter((a) => a.activa && a.jefeId === id)
      .map((a) => `Jefatura del área ${a.nombre}`);
    const empresa = await this.empresas.detalle(trx, empresaId);
    const respaldo =
      empresa?.aprobadorRespaldoId === id ? ['Aprobador de respaldo de la empresa'] : [];
    return [...jefaturas, ...respaldo, ...(await this.procesos.pendientesDe(trx, id))];
  }

  private inhabilitar(
    acceso: ContextoAcceso,
    id: string,
    estado: 'Inactivo' | 'Bloqueado',
    desde: EstadoUsuario[],
    { urgente, motivo }: Inhabilitacion,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      // Primero el administrador: el bloqueo ordena las bajas simultáneas.
      await this.accesos.protegerUltimoAdministrador(trx, acceso.empresaId, id);
      const { cuenta } = await this.objetivo(trx, id);
      if (!desde.includes(cuenta.estado)) throw transicionInvalida();

      const pendientes = await this.pendientesDe(trx, acceso.empresaId, id);
      if (urgente && !motivo) {
        throw new ErrorValidacion('La baja urgente requiere un motivo.', 'motivo');
      }
      if (pendientes.length > 0) {
        if (!urgente) {
          throw new Conflicto(
            'TIENE_RESPONSABILIDADES',
            'Reemplace primero sus responsabilidades o declare una baja urgente.',
          );
        }
        await this.repositorio.insertarAlerta(trx, acceso.empresaId, {
          usuarioId: id,
          pendientes,
          motivo: motivo as string,
          fechaCreacion: this.reloj.ahora(),
        });
      }
      await this.cuentas.cambiarEstado(trx, id, estado);
      await this.procesos.usuarioCambiado(trx, id);
      await this.auditarEstado(trx, acceso, id, cuenta.estado, estado, origen, {
        motivo: motivo ?? null,
        urgente: Boolean(urgente),
      });
    });
  }

  private async exigirUbicacion(
    trx: Transaccion,
    datos: DatosPersona,
    actual?: Persona,
  ): Promise<void> {
    if (datos.areaId && datos.areaId !== actual?.areaId) {
      const areas = await this.repositorio.areas(trx);
      if (!areas.some((a) => a.id === datos.areaId && a.activa)) {
        throw new ErrorValidacion('El área no existe o está desactivada.', 'areaId');
      }
    }
    if (datos.cargoId && datos.cargoId !== actual?.cargoId) {
      const cargos = await this.repositorio.cargos(trx);
      if (!cargos.some((c) => c.id === datos.cargoId && c.activo)) {
        throw new ErrorValidacion('El cargo no existe o está desactivado.', 'cargoId');
      }
    }
  }

  /** La ficha con nombres de área y cargo en lugar de identificadores. */
  private async legible(trx: Transaccion, datos: DatosPersona) {
    const area = (await this.repositorio.areas(trx)).find((a) => a.id === datos.areaId);
    const cargo = (await this.repositorio.cargos(trx)).find((c) => c.id === datos.cargoId);
    return {
      nombres: datos.nombres,
      apellidos: datos.apellidos,
      area: area?.nombre ?? null,
      cargo: cargo?.nombre ?? null,
    };
  }

  private auditarEstado(
    trx: Transaccion,
    actor: { empresaId: string; usuarioId: string },
    id: string,
    antes: string,
    despues: string,
    origen: OrigenPeticion,
    detalle?: Detalle,
  ): Promise<void> {
    return this.auditar(
      trx,
      actor,
      'usuario.estado',
      id,
      origen,
      { estado: despues, ...detalle },
      diferencias({ estado: antes }, { estado: despues }, ['estado']),
    );
  }

  private auditar(
    trx: Transaccion,
    actor: { empresaId: string; usuarioId: string },
    accion: Accion,
    id: string,
    origen: OrigenPeticion,
    detalle?: Detalle,
    cambios?: Cambio[],
  ): Promise<void> {
    return this.auditoria.registrar(
      trx,
      actor.empresaId,
      {
        usuarioId: actor.usuarioId,
        accion,
        entidad: 'usuario',
        entidadId: id,
        resultado: 'exito',
        detalle,
        cambios,
      },
      origen,
    );
  }
}
