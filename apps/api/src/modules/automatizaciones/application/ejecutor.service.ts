/**
 * HU-038 y HU-039: encola una ejecución en la misma transacción del hecho y la cumple después,
 * con los permisos de quien guardó la regla.
 */
import { randomUUID } from 'node:crypto';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { empresaDe, TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { AccesoDenegado, Conflicto, ErrorApi } from '../../../shared/errores';
import { EventosDeNegocio, type Hecho } from '../../../shared/eventos-negocio';
import { diaEn, sumarDias } from '../../../shared/fechas';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Registro } from '../../../shared/registro';
import { Reloj } from '../../../shared/reloj';
import { Planificador } from '../../../shared/tareas';
import { AccesosService, type ContextoAcceso, type Operacion } from '../../accesos';
import { type Empresa, type Modulo, RepositorioEmpresas } from '../../empresas';
import { NotificacionesService } from '../../notificaciones';
import { SolicitudesService } from '../../solicitudes';
import { TareasService } from '../../tareas';
import { type AccionRegla, cumple, espera, NIVEL_MAXIMO } from '../domain/regla';
import { type Ejecucion, RepositorioAutomatizaciones, type Regla } from './repositorio';

const LOTE = 20;
const RESERVA_SEG = 120;

@Injectable()
export class EjecutorService implements OnModuleInit {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly registro: Registro,
    private readonly planificador: Planificador,
    private readonly eventos: EventosDeNegocio,
    private readonly repositorio: RepositorioAutomatizaciones,
    private readonly empresas: RepositorioEmpresas,
    private readonly accesos: AccesosService,
    private readonly notificaciones: NotificacionesService,
    private readonly tareas: TareasService,
    private readonly solicitudes: SolicitudesService,
  ) {}

  onModuleInit(): void {
    this.eventos.alOcurrir((trx, hecho, nivel) => this.encolar(trx, hecho, nivel));
    this.planificador.registrar({
      nombre: 'automatizaciones',
      ejecutar: () => this.ejecutarPendientes(),
    });
  }

  private async encolar(trx: Transaccion, hecho: Hecho, nivel: number): Promise<void> {
    const reglas = (await this.repositorio.activas(trx, hecho.entidad, hecho.evento)).filter((r) =>
      cumple(r.condiciones, hecho.datos),
    );
    if (reglas.length === 0) return;
    const empresaId = await empresaDe(trx);
    const cortada = nivel >= NIVEL_MAXIMO;
    for (const regla of reglas) {
      await this.repositorio.encolar(trx, empresaId, {
        reglaId: regla.id,
        eventoId: `${hecho.entidad}:${hecho.entidadId}:${hecho.evento}:${hecho.version}`,
        entidad: hecho.entidad,
        entidadId: hecho.entidadId,
        datos: hecho.datos,
        nivel: nivel + 1,
        estado: cortada ? 'Omitida' : 'Pendiente',
        error: cortada ? 'La cadena de automatizaciones llegó al tercer nivel.' : null,
        creada: this.reloj.ahora(),
      });
    }
  }

  /** Una empresa suspendida conserva sus pendientes para cuando se reactive (HU-004 CA3). */
  async ejecutarPendientes(): Promise<void> {
    const activas = (await this.db.comoPlataforma((trx) => this.empresas.ids(trx))).filter(
      (e) => e.estado === 'Activa',
    );
    for (const { id: empresaId } of activas) {
      const ahora = this.reloj.ahora();
      const lote = await this.db.enEmpresa(empresaId, (trx) =>
        this.repositorio.reclamar(trx, ahora, this.sumar(ahora, RESERVA_SEG), LOTE),
      );
      for (const ejecucion of lote) await this.cumplir(empresaId, ejecucion);
    }
  }

  private async cumplir(empresaId: string, ejecucion: Ejecucion): Promise<void> {
    const regla = await this.db.enEmpresa(empresaId, (trx) =>
      this.repositorio.regla(trx, ejecucion.reglaId),
    );
    if (!regla?.activa) {
      await this.resolver(empresaId, ejecucion, 'Omitida', 'La regla se desactivó.');
      return;
    }
    const intentos = ejecucion.intentos + 1;
    try {
      await this.eventos.encadenado(ejecucion.nivel, () =>
        this.actuar(empresaId, regla, ejecucion),
      );
    } catch (error) {
      // HU-039 CA3: solo lo transitorio se reintenta; un rechazo de la aplicación no cambia.
      const propio = error instanceof ErrorApi;
      const transitorio = !propio || error.estado >= 500 || error.estado === 429;
      const proximo = transitorio ? espera(intentos) : null;
      const mensaje = propio ? error.message : 'Fallo temporal al ejecutar la acción.';
      if (!propio) {
        this.registro.escribir('aviso', 'Falló una automatización', {
          ejecucionId: ejecucion.id,
          intentos,
          tipo: error instanceof Error ? error.name : typeof error,
        });
      }
      await this.resolver(
        empresaId,
        { ...ejecucion, intentos },
        proximo === null ? 'Fallida' : 'Pendiente',
        mensaje,
        proximo ?? 0,
      );
      return;
    }
    await this.resolver(empresaId, { ...ejecucion, intentos }, 'Exitosa', null);
  }

  private resolver(
    empresaId: string,
    ejecucion: Ejecucion,
    estado: Ejecucion['estado'],
    error: string | null,
    esperaSeg = 0,
  ): Promise<void> {
    const ahora = this.reloj.ahora();
    return this.db.enEmpresa(empresaId, (trx) =>
      this.repositorio.resolver(trx, ejecucion.id, {
        estado,
        intentos: ejecucion.intentos,
        error: error?.slice(0, 300) ?? null,
        proximo: this.sumar(ahora, esperaSeg),
        terminada: estado === 'Pendiente' ? null : ahora,
      }),
    );
  }

  /** La clave de idempotencia es la ejecución: un reintento no repite lo ya hecho. */
  private async actuar(empresaId: string, regla: Regla, ejecucion: Ejecucion): Promise<void> {
    const origen: OrigenPeticion = { correlacionId: randomUUID(), ip: null };
    const clave = `auto:${ejecucion.id}`;
    const accion = regla.accion;
    const como = (modulo: Modulo, operacion: Operacion) =>
      this.contexto(empresaId, regla.autorId, modulo, operacion);

    switch (accion.tipo) {
      case 'notificar':
        await this.notificar(empresaId, accion, ejecucion);
        return;
      case 'crear_tarea': {
        const { acceso, empresa } = await como('tareas', 'crear');
        const dia = diaEn(empresa.zonaHoraria, ejecucion.creada);
        await this.tareas.crear(
          acceso,
          {
            titulo: accion.titulo,
            descripcion: accion.descripcion,
            prioridad: accion.prioridad,
            fechaLimite: sumarDias(dia, accion.diasPlazo),
            responsableId: accion.responsableId,
            areaId: accion.areaId,
          },
          ejecucion.entidad === 'solicitud'
            ? { entidadTipo: 'solicitud', entidadId: ejecucion.entidadId }
            : { entidadTipo: null, entidadId: null },
          clave,
          origen,
        );
        return;
      }
      case 'asignar_tarea': {
        const { acceso } = await como('tareas', 'editar');
        await this.tareas.asignar(acceso, ejecucion.entidadId, accion.responsableId, origen);
        return;
      }
      case 'iniciar_flujo': {
        const { acceso } = await como('solicitudes', 'crear');
        const id = await this.solicitudes.crear(
          acceso,
          accion.tipoId,
          { asunto: accion.asunto },
          `${clave}:crear`,
          origen,
        );
        await this.solicitudes.enviar(acceso, id, 1, `${clave}:enviar`, origen);
      }
    }
  }

  private notificar(
    empresaId: string,
    accion: Extract<AccionRegla, { tipo: 'notificar' }>,
    ejecucion: Ejecucion,
  ): Promise<void> {
    return this.db.enEmpresa(empresaId, async (trx) => {
      const destinatarios = accion.usuarioId
        ? [accion.usuarioId]
        : await this.accesos.usuariosConRol(trx, accion.rolId as string);
      if (destinatarios.length === 0) {
        throw new Conflicto('SIN_DESTINATARIOS', 'Nadie tiene ese rol.');
      }
      const seccion = ejecucion.entidad === 'tarea' ? 'tareas' : 'solicitudes';
      await this.notificaciones.notificar(trx, {
        empresaId,
        destinatarios,
        tipo: 'automatizacion',
        claveEvento: `auto:${ejecucion.id}`,
        titulo: accion.mensaje,
        // RN-009: el mensaje lo escribió una persona; no viaja en el correo.
        asunto: 'Aviso de una automatización',
        enlace: `/${seccion}/${ejecucion.entidadId}`,
        correo: {
          codigo: ejecucion.datos.codigo ?? '',
          tipoSolicitud: ejecucion.entidad === 'tarea' ? 'Tarea' : 'Solicitud',
          estado: ejecucion.datos.estado ?? '',
        },
      });
    });
  }

  /** CA4: se actúa como el autor, y solo si hoy todavía puede. */
  private contexto(
    empresaId: string,
    usuarioId: string,
    modulo: Modulo,
    operacion: Operacion,
  ): Promise<{ acceso: ContextoAcceso; empresa: Empresa }> {
    return this.db.enEmpresa(empresaId, async (trx) => {
      const empresa = await this.empresas.detalle(trx, empresaId);
      if (!empresa?.modulos.includes(modulo)) {
        throw new Conflicto('MODULO_DESHABILITADO', 'El módulo de la acción no está habilitado.');
      }
      if (!(await this.accesos.esElegible(trx, usuarioId))) {
        throw new Conflicto('AUTOR_INACTIVO', 'Quien guardó la regla ya no puede ejecutarla.');
      }
      const efectivos = await this.accesos.efectivos(trx, usuarioId);
      const alcance = efectivos.permisos.get(`${modulo}.${operacion}`);
      if (!alcance) throw new AccesoDenegado(modulo);
      return {
        empresa,
        acceso: { usuarioId, empresaId, alcance, efectivos, modulos: empresa.modulos },
      };
    });
  }

  private sumar(fecha: Date, segundos: number): Date {
    return new Date(fecha.getTime() + segundos * 1000);
  }
}
