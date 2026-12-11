/** HU-071: pasarela de pagos, cobro automático, reintentos y suspensión con gracia. */
import { randomUUID } from 'node:crypto';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { Conflicto, ErrorApi } from '../../../shared/errores';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Registro } from '../../../shared/registro';
import { Reloj } from '../../../shared/reloj';
import { Planificador } from '../../../shared/tareas';
import { AccesosService, type ContextoAcceso } from '../../accesos';
import { type Accion, AuditoriaService, type Resultado } from '../../auditoria';
import { RepositorioEmpresas } from '../../empresas';
import { NotificacionesService } from '../../notificaciones';
import {
  DIAS_ANTES_DEL_COBRO,
  dinero,
  finDeGracia,
  graciaTerminada,
  proximoReintento,
} from '../domain/pagos';
import { estadoDe, type EstadoSuscripcion, permitida, restarDias } from '../domain/suscripcion';
import { type EventoDePago, PasarelaPagos } from './pasarela-pagos';
import { PlataformaService } from './plataforma.service';
import { type Pago, RepositorioPagos } from './repositorio-pagos';
import {
  RepositorioPlanes,
  RepositorioSuscripciones,
  type Suscripcion,
} from './repositorio-plataforma';
import { diaEn, SuscripcionesService } from './suscripciones.service';

/** A dónde vuelve la persona cuando termina en la página del proveedor. */
export const RETORNO_DEL_PAGO = '/mi-plan';
const PAGOS_VISIBLES = 12;

export interface VistaPago {
  id: string;
  plan: string;
  monto: number;
  moneda: string;
  meses: number;
  origen: 'manual' | 'automatico';
  estado: Pago['estado'];
  fecha: Date;
  ultimoError: string | null;
}

export interface EstadoPagos {
  disponible: boolean;
  demostracion: boolean;
  suscripcion: { id: string; plan: string; fin: string; estado: EstadoSuscripcion } | null;
  precio: { monto: number; moneda: string; meses: number } | null;
  puedePagar: boolean;
  /** Por qué no puede pagar ahora; nulo si puede. */
  motivo: string | null;
  metodo: { etiqueta: string; fecha: Date } | null;
  renovacionAutomatica: boolean;
  /** Si hay un cobro automático fallido: hasta cuándo la empresa sigue activa sin pagar. */
  graciaHasta: Date | null;
  pagos: VistaPago[];
}

export type ResultadoWebhook = 'procesado' | 'duplicado' | 'ignorado';

@Injectable()
export class PagosService implements OnModuleInit {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly pasarela: PasarelaPagos,
    private readonly repositorio: RepositorioPagos,
    private readonly suscripciones: RepositorioSuscripciones,
    private readonly planes: RepositorioPlanes,
    private readonly empresas: RepositorioEmpresas,
    private readonly servicioSuscripciones: SuscripcionesService,
    private readonly plataforma: PlataformaService,
    private readonly accesos: AccesosService,
    private readonly notificaciones: NotificacionesService,
    private readonly auditoria: AuditoriaService,
    private readonly planificador: Planificador,
    private readonly registro: Registro,
  ) {}

  onModuleInit(): void {
    this.planificador.registrar({ nombre: 'pagos', ejecutar: () => this.revisar() });
  }

  estado(acceso: ContextoAcceso): Promise<EstadoPagos> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const { vigente, estado, plan } = await this.situacion(trx, acceso.empresaId);
      const metodo = await this.repositorio.metodo(trx);
      const abiertos = await this.repositorio.fallidosAbiertos(trx);
      const primero = abiertos
        .map((p) => p.primerFallo)
        .filter((f): f is Date => f !== null)
        .sort((a, b) => a.getTime() - b.getTime())[0];
      const motivo = this.motivoNoPagable(vigente, estado, plan?.precio ?? null);
      return {
        disponible: this.pasarela.disponible,
        demostracion: this.pasarela.demostracion,
        suscripcion:
          vigente && estado
            ? { id: vigente.id, plan: vigente.plan, fin: vigente.fin, estado }
            : null,
        precio:
          plan?.precio != null && plan.moneda
            ? { monto: plan.precio, moneda: plan.moneda, meses: plan.meses }
            : null,
        puedePagar: this.pasarela.disponible && motivo === null,
        motivo: this.pasarela.disponible ? motivo : 'Los pagos en línea no están habilitados.',
        metodo: metodo ? { etiqueta: metodo.etiqueta, fecha: metodo.fecha } : null,
        renovacionAutomatica: vigente
          ? await this.repositorio.renovacionAutomatica(trx, vigente.id)
          : false,
        graciaHasta: primero ? finDeGracia(primero) : null,
        pagos: (await this.repositorio.recientes(trx, PAGOS_VISIBLES)).map((p) => ({
          id: p.id,
          plan: p.plan,
          monto: p.monto,
          moneda: p.moneda,
          meses: p.meses,
          origen: p.origen,
          estado: p.estado,
          fecha: p.fechaPago ?? p.fechaCreacion,
          ultimoError: p.ultimoError,
        })),
      };
    });
  }

  /** CA1: devuelve la página del proveedor donde se captura la tarjeta; aquí no se recibe. */
  async iniciar(
    acceso: ContextoAcceso,
    guardarMetodo: boolean,
    origen: OrigenPeticion,
  ): Promise<{ pagoId: string; urlPago: string }> {
    if (!this.pasarela.disponible) {
      throw new ErrorApi(503, 'PASARELA_NO_DISPONIBLE', 'Los pagos en línea no están habilitados.');
    }
    const ahora = this.reloj.ahora();
    const pago = await this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const { vigente, estado, plan } = await this.situacion(trx, acceso.empresaId);
      const motivo = this.motivoNoPagable(vigente, estado, plan?.precio ?? null);
      if (motivo || !vigente || !plan || plan.precio === null || !plan.moneda) {
        throw new Conflicto('PAGO_NO_DISPONIBLE', motivo ?? 'No hay nada que pagar.');
      }
      await this.repositorio.expirarPendientes(trx, vigente.id);
      const nuevo: Pago = {
        id: randomUUID(),
        suscripcionId: vigente.id,
        plan: plan.nombre,
        monto: plan.precio,
        moneda: plan.moneda,
        meses: plan.meses,
        origen: 'manual',
        estado: 'pendiente',
        proveedor: this.pasarela.id,
        sesionExterna: null,
        cicloFin: vigente.fin,
        guardarMetodo,
        intentos: 0,
        proximoIntento: null,
        primerFallo: null,
        ultimoError: null,
        suspendio: false,
        creadoPor: acceso.usuarioId,
        fechaCreacion: ahora,
        fechaPago: null,
      };
      await this.repositorio.insertar(trx, acceso.empresaId, nuevo);
      await this.auditar(trx, acceso.empresaId, 'pago.creacion', nuevo, acceso.usuarioId, origen, {
        monto: nuevo.monto,
        moneda: nuevo.moneda,
      });
      return nuevo;
    });
    try {
      const sesion = await this.pasarela.crearSesion({
        pagoId: pago.id,
        empresaId: acceso.empresaId,
        monto: pago.monto,
        moneda: pago.moneda,
        descripcion: `Renovación del plan ${pago.plan} (${pago.meses} meses)`,
        guardarMetodo,
        retorno: RETORNO_DEL_PAGO,
      });
      await this.db.enEmpresa(acceso.empresaId, async (trx) => {
        await this.repositorio.actualizar(trx, pago.id, { sesionExterna: sesion.sesionExterna });
      });
      await this.db.sinEmpresa((trx) =>
        this.repositorio.registrarSesion(trx, {
          proveedor: this.pasarela.id,
          sesionExterna: sesion.sesionExterna,
          empresaId: acceso.empresaId,
          pagoId: pago.id,
          creada: ahora,
        }),
      );
      return { pagoId: pago.id, urlPago: sesion.urlPago };
    } catch (error) {
      await this.db.enEmpresa(acceso.empresaId, (trx) =>
        this.repositorio.actualizar(trx, pago.id, {
          estado: 'expirado',
          ultimoError: 'sin_sesion',
        }),
      );
      this.registro.escribir('error', 'No se pudo abrir la sesión de pago', {
        tipo: error instanceof Error ? error.name : typeof error,
      });
      throw new ErrorApi(502, 'PASARELA_NO_RESPONDE', 'No se pudo abrir la página de pago.');
    }
  }

  /**
   * CA2: el evento se verifica antes de leerlo y se procesa una sola vez. El registro del evento
   * y sus efectos van en la misma transacción: si algo falla, el proveedor puede reenviarlo.
   */
  async recibirWebhook(
    proveedor: string,
    cuerpo: Buffer,
    firma: string | undefined,
    origen: OrigenPeticion,
  ): Promise<ResultadoWebhook> {
    const ahora = this.reloj.ahora();
    const evento =
      proveedor === this.pasarela.id ? this.pasarela.leerEvento(cuerpo, firma, ahora) : null;
    if (!evento) {
      await this.auditoria.registrarAparte(
        null,
        {
          usuarioId: null,
          accion: 'pago.webhook_rechazado',
          entidad: 'pago',
          entidadId: null,
          resultado: 'denegado',
          detalle: { proveedor: proveedor.slice(0, 30) },
        },
        origen,
      );
      throw new ErrorApi(400, 'FIRMA_INVALIDA', 'No se pudo verificar el evento.');
    }
    const sesion = await this.db.sinEmpresa((trx) =>
      this.repositorio.sesion(trx, proveedor, evento.sesionExterna),
    );
    if (!sesion) return 'ignorado';
    return this.db.enEmpresa(sesion.empresaId, async (trx) => {
      const nuevo = await this.repositorio.registrarEvento(trx, {
        proveedor,
        eventoId: evento.id,
        tipo: evento.tipo,
        empresaId: sesion.empresaId,
        recibido: ahora,
      });
      if (!nuevo) return 'duplicado';
      const pago = await this.repositorio.buscar(trx, sesion.pagoId);
      if (!pago) return 'ignorado';
      await this.aplicarEvento(trx, sesion.empresaId, pago, evento, origen);
      return 'procesado';
    });
  }

  async fijarRenovacionAutomatica(
    acceso: ContextoAcceso,
    activar: boolean,
    origen: OrigenPeticion,
  ): Promise<void> {
    await this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const { vigente } = await this.situacion(trx, acceso.empresaId);
      if (!vigente) throw new Conflicto('SIN_SUSCRIPCION', 'La empresa no tiene una suscripción.');
      if (activar && !(await this.repositorio.metodo(trx))) {
        throw new Conflicto(
          'SIN_METODO_DE_PAGO',
          'Guarde un método de pago al pagar para activar la renovación automática.',
        );
      }
      await this.repositorio.fijarRenovacionAutomatica(trx, vigente.id, activar);
      await this.auditoria.registrar(
        trx,
        acceso.empresaId,
        {
          usuarioId: acceso.usuarioId,
          accion: 'pago.renovacion_automatica',
          entidad: 'suscripcion',
          entidadId: vigente.id,
          resultado: 'exito',
          detalle: { activada: activar },
        },
        origen,
      );
    });
  }

  async quitarMetodo(acceso: ContextoAcceso, origen: OrigenPeticion): Promise<void> {
    await this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const { vigente } = await this.situacion(trx, acceso.empresaId);
      await this.repositorio.quitarMetodo(trx);
      if (vigente) await this.repositorio.fijarRenovacionAutomatica(trx, vigente.id, false);
      await this.auditoria.registrar(
        trx,
        acceso.empresaId,
        {
          usuarioId: acceso.usuarioId,
          accion: 'pago.metodo',
          entidad: 'empresa',
          entidadId: acceso.empresaId,
          resultado: 'exito',
          detalle: { accion: 'quitado' },
        },
        origen,
      );
    });
  }

  /** Tarea periódica: cobros por vencer, reintentos y suspensión al cumplirse la gracia. */
  async revisar(): Promise<void> {
    const registradas = await this.db.comoPlataforma((trx) => this.empresas.ids(trx));
    for (const { id, estado, depuradaEn } of registradas) {
      if (depuradaEn || (estado !== 'Activa' && estado !== 'Suspendida')) continue;
      try {
        await this.db.enEmpresa(id, (trx) =>
          this.revisarEmpresa(trx, id, { correlacionId: randomUUID(), ip: null }),
        );
      } catch (error) {
        this.registro.escribir('error', 'Falló la revisión de cobros', {
          tipo: error instanceof Error ? error.name : typeof error,
        });
      }
    }
  }

  private async revisarEmpresa(
    trx: Transaccion,
    empresaId: string,
    origen: OrigenPeticion,
  ): Promise<void> {
    const ahora = this.reloj.ahora();
    const empresa = await this.empresas.detalle(trx, empresaId);
    if (!empresa) return;
    const activa = empresa.estado === 'Activa';

    // Reintentos de un cobro fallido (CA3).
    if (activa) {
      for (const pago of await this.repositorio.porReintentar(trx, ahora)) {
        await this.auditar(trx, empresaId, 'pago.reintento', pago, null, origen, {
          intento: pago.intentos + 1,
        });
        await this.cobrarAutomatico(trx, empresaId, pago, origen);
      }
    }

    // El cobro del ciclo que vence, una sola vez por ciclo.
    const { vigente, estado, plan } = await this.situacion(trx, empresaId);
    if (activa && vigente && plan?.precio != null && plan.moneda) {
      const hoy = diaEn(empresa.zonaHoraria, ahora);
      const metodo = await this.repositorio.metodo(trx);
      if (
        metodo &&
        estado &&
        permitida('renovar', estado) &&
        hoy >= restarDias(vigente.fin, DIAS_ANTES_DEL_COBRO) &&
        (await this.repositorio.renovacionAutomatica(trx, vigente.id)) &&
        !(await this.repositorio.automaticoDeCiclo(trx, vigente.id, vigente.fin))
      ) {
        const nuevo: Pago = {
          id: randomUUID(),
          suscripcionId: vigente.id,
          plan: plan.nombre,
          monto: plan.precio,
          moneda: plan.moneda,
          meses: plan.meses,
          origen: 'automatico',
          estado: 'pendiente',
          proveedor: metodo.proveedor,
          sesionExterna: null,
          cicloFin: vigente.fin,
          guardarMetodo: false,
          intentos: 0,
          proximoIntento: null,
          primerFallo: null,
          ultimoError: null,
          suspendio: false,
          creadoPor: metodo.creadoPor,
          fechaCreacion: ahora,
          fechaPago: null,
        };
        if (await this.repositorio.insertarAutomatico(trx, empresaId, nuevo)) {
          await this.auditar(trx, empresaId, 'pago.creacion', nuevo, null, origen, {
            monto: nuevo.monto,
            moneda: nuevo.moneda,
            automatico: true,
          });
          await this.cobrarAutomatico(trx, empresaId, nuevo, origen);
        }
      }
    }

    // CA3: terminada la gracia sin pagar, se suspende la empresa; se levanta al pagar.
    if (activa) {
      for (const pago of await this.repositorio.fallidosAbiertos(trx)) {
        if (!pago.primerFallo || !graciaTerminada(pago.primerFallo, ahora)) continue;
        await this.plataforma.cambiarEstadoEn(
          trx,
          pago.creadoPor,
          empresaId,
          'Suspendida',
          'Falta de pago: terminó la gracia de 15 días.',
          origen,
        );
        await this.repositorio.actualizar(trx, pago.id, { suspendio: true });
        await this.auditar(trx, empresaId, 'pago.suspension', pago, null, origen, {
          primerFallo: pago.primerFallo.toISOString(),
        });
        await this.avisar(trx, empresaId, pago, {
          titulo: 'La empresa fue suspendida por falta de pago',
          clave: 'suspension',
          estado: 'Suspendida',
        });
        break;
      }
    }
  }

  private async cobrarAutomatico(
    trx: Transaccion,
    empresaId: string,
    pago: Pago,
    origen: OrigenPeticion,
  ): Promise<void> {
    const metodo = await this.repositorio.metodo(trx);
    if (!metodo) {
      await this.fallar(trx, empresaId, pago, 'sin_metodo', origen);
      return;
    }
    let resultado;
    try {
      resultado = await this.pasarela.cobrar({
        pagoId: pago.id,
        referencia: metodo.referencia,
        monto: pago.monto,
        moneda: pago.moneda,
      });
    } catch {
      resultado = { resultado: 'fallido' as const, error: 'pasarela_sin_respuesta' };
    }
    if (resultado.resultado === 'pagado') await this.confirmar(trx, empresaId, pago, null, origen);
    else await this.fallar(trx, empresaId, pago, resultado.error ?? 'cobro_fallido', origen);
  }

  private async aplicarEvento(
    trx: Transaccion,
    empresaId: string,
    pago: Pago,
    evento: EventoDePago,
    origen: OrigenPeticion,
  ): Promise<void> {
    if (evento.tipo === 'pago.exitoso') {
      await this.confirmar(trx, empresaId, pago, evento.metodo, origen);
    } else {
      await this.fallar(trx, empresaId, pago, evento.error ?? 'cobro_fallido', origen);
    }
  }

  /** Renueva la suscripción, guarda el método si se pidió y levanta la suspensión por falta de pago. */
  private async confirmar(
    trx: Transaccion,
    empresaId: string,
    pago: Pago,
    metodo: EventoDePago['metodo'],
    origen: OrigenPeticion,
  ): Promise<void> {
    if (pago.estado === 'pagado') return;
    const ahora = this.reloj.ahora();
    const fin = await this.servicioSuscripciones.renovarEn(
      trx,
      pago.creadoPor,
      empresaId,
      pago.suscripcionId,
      pago.meses,
      origen,
    );
    await this.repositorio.actualizar(trx, pago.id, {
      estado: 'pagado',
      fechaPago: ahora,
      ultimoError: null,
      proximoIntento: null,
    });
    if (pago.guardarMetodo && metodo) {
      await this.repositorio.guardarMetodo(trx, empresaId, {
        proveedor: pago.proveedor,
        referencia: metodo.referencia,
        etiqueta: metodo.etiqueta.slice(0, 80),
        creadoPor: pago.creadoPor,
        fecha: ahora,
      });
      await this.auditoria.registrar(
        trx,
        empresaId,
        {
          usuarioId: pago.creadoPor,
          accion: 'pago.metodo',
          entidad: 'empresa',
          entidadId: empresaId,
          resultado: 'exito',
          detalle: { accion: 'guardado' },
        },
        origen,
      );
    }
    // Un pago que ya no puede aplicarse (la suscripción estaba al día) queda registrado y se avisa.
    await this.auditar(trx, empresaId, 'pago.confirmacion', pago, null, origen, {
      monto: pago.monto,
      moneda: pago.moneda,
      aplicado: fin !== null,
    });
    await this.avisar(trx, empresaId, pago, {
      titulo:
        fin !== null
          ? `Pago recibido: ${dinero(pago.monto, pago.moneda)}. Su plan está vigente hasta el ${fin}.`
          : `Pago recibido: ${dinero(pago.monto, pago.moneda)}, pero la suscripción ya estaba al día. Contacte a soporte.`,
      clave: 'confirmado',
      estado: 'Pagado',
    });
    await this.levantarSuspension(trx, empresaId, pago, origen);
  }

  private async levantarSuspension(
    trx: Transaccion,
    empresaId: string,
    pago: Pago,
    origen: OrigenPeticion,
  ): Promise<void> {
    const suspendidos = await this.repositorio.conSuspension(trx);
    if (suspendidos.length === 0) return;
    const empresa = await this.empresas.detalle(trx, empresaId);
    if (empresa?.estado === 'Suspendida') {
      await this.plataforma.cambiarEstadoEn(
        trx,
        pago.creadoPor,
        empresaId,
        'Activa',
        'Pago recibido: se levanta la suspensión por falta de pago.',
        origen,
      );
      await this.auditar(trx, empresaId, 'pago.reactivacion', pago, null, origen, {});
    }
    for (const s of suspendidos) await this.repositorio.actualizar(trx, s.id, { suspendio: false });
  }

  /** CA3: un cobro fallido avisa y, si es automático, programa el reintento. */
  private async fallar(
    trx: Transaccion,
    empresaId: string,
    pago: Pago,
    error: string,
    origen: OrigenPeticion,
  ): Promise<void> {
    if (pago.estado === 'pagado') return;
    const ahora = this.reloj.ahora();
    const intentos = pago.intentos + 1;
    const primerFallo = pago.primerFallo ?? ahora;
    const siguiente = pago.origen === 'automatico' ? proximoReintento(primerFallo, intentos) : null;
    await this.repositorio.actualizar(trx, pago.id, {
      estado: 'fallido',
      intentos,
      primerFallo,
      proximoIntento: siguiente,
      ultimoError: error.slice(0, 60),
    });
    await this.auditar(trx, empresaId, 'pago.fallo', pago, null, origen, {
      error: error.slice(0, 60),
      intento: intentos,
    });
    const hasta = finDeGracia(primerFallo).toISOString().slice(0, 10);
    await this.avisar(trx, empresaId, pago, {
      titulo:
        pago.origen === 'automatico'
          ? `No se pudo cobrar la renovación (${dinero(pago.monto, pago.moneda)}). ` +
            (siguiente ? 'Se volverá a intentar. ' : 'No habrá más intentos automáticos. ') +
            `Regularice el pago antes del ${hasta} para evitar la suspensión.`
          : `El pago de ${dinero(pago.monto, pago.moneda)} no se completó. Puede intentarlo de nuevo.`,
      clave: `fallo:${intentos}`,
      estado: 'Fallido',
    });
  }

  private async avisar(
    trx: Transaccion,
    empresaId: string,
    pago: Pago,
    datos: { titulo: string; clave: string; estado: string },
  ): Promise<void> {
    const destinatarios = await this.accesos.conPermisoEnEmpresa(trx, [
      ['configuracion', 'editar'],
    ]);
    await this.notificaciones.notificar(trx, {
      empresaId,
      destinatarios,
      tipo: 'pago',
      titulo: datos.titulo.slice(0, 200),
      asunto: 'Aviso de pago',
      enlace: RETORNO_DEL_PAGO,
      claveEvento: `pago:${pago.id}:${datos.clave}`,
      correo: { codigo: pago.id.slice(0, 8), tipoSolicitud: 'Pago de plan', estado: datos.estado },
    });
  }

  private async situacion(
    trx: Transaccion,
    empresaId: string,
  ): Promise<{
    vigente: Suscripcion | undefined;
    estado: EstadoSuscripcion | null;
    plan: Awaited<ReturnType<RepositorioPlanes['buscar']>>;
  }> {
    const empresa = await this.empresas.detalle(trx, empresaId);
    const vigente = (await this.suscripciones.deEmpresa(trx)).find(
      (s) => s.situacion !== 'Cancelada',
    );
    const hoy = diaEn(empresa?.zonaHoraria ?? 'UTC', this.reloj.ahora());
    const plan = vigente?.planId ? await this.planes.buscar(trx, vigente.planId) : null;
    return { vigente, estado: vigente ? estadoDe(vigente, hoy) : null, plan };
  }

  /** Solo se renueva lo que el catálogo permite renovar (sección 4.2). */
  private motivoNoPagable(
    vigente: Suscripcion | undefined,
    estado: EstadoSuscripcion | null,
    precio: number | null,
  ): string | null {
    if (!vigente || !estado) return 'La empresa no tiene una suscripción.';
    if (precio === null) return 'Su plan no tiene precio para pagar en línea. Contacte a soporte.';
    if (!permitida('renovar', estado)) {
      return 'La suscripción está al día: podrá renovarla cuando falten 30 días para su fin.';
    }
    return null;
  }

  private auditar(
    trx: Transaccion,
    empresaId: string,
    accion: Accion,
    pago: Pago,
    usuarioId: string | null,
    origen: OrigenPeticion,
    detalle: Record<string, string | number | boolean | null>,
    resultado: Resultado = 'exito',
  ): Promise<void> {
    return this.auditoria.registrar(
      trx,
      empresaId,
      {
        usuarioId,
        accion,
        entidad: 'pago',
        entidadId: pago.id,
        resultado,
        detalle,
      },
      origen,
    );
  }
}
