/** HU-034 y HU-087: carga, análisis y descarga de adjuntos. */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { Almacen } from '../../../shared/almacen';
import { Antivirus, type Veredicto } from '../../../shared/antivirus';
import type { ArchivoSubido } from '../../../shared/archivos';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { claveTenant } from '../../../shared/clave-tenant';
import { MAXIMO_ADJUNTOS, nombreSeguro, revisarDocumento } from '../../../shared/documentos';
import {
  AccesoDenegado,
  Conflicto,
  ErrorValidacion,
  RecursoNoEncontrado,
} from '../../../shared/errores';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Registro } from '../../../shared/registro';
import { Reloj } from '../../../shared/reloj';
import type { ContextoAcceso } from '../../accesos';
import { type Accion, AuditoriaService, type Detalle, type Resultado } from '../../auditoria';
import { ConsumoDeEmpresa, RepositorioEmpresas } from '../../empresas';
import { type Adjunto, editable, type Solicitud } from '../domain/solicitud';
import { type Permitido, PermisosSolicitudService } from './permisos.service';
import { RepositorioAdjuntos, RepositorioTipos } from './repositorios';
import { estadoNoPermite } from './solicitudes.service';

const ENLACE_SEG = 5 * 60;
const LOTE = 10;
const RESERVA_SEG = 120;
const ESPERA_MAXIMA_SEG = 3600;

const huella = (dato: Buffer | string): Buffer => createHash('sha256').update(dato).digest();

export interface Carga {
  requisito?: string;
  sensible?: boolean;
}

@Injectable()
export class AdjuntosService implements OnModuleInit {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly almacen: Almacen,
    private readonly antivirus: Antivirus,
    private readonly registro: Registro,
    private readonly repositorio: RepositorioAdjuntos,
    private readonly tipos: RepositorioTipos,
    private readonly permisos: PermisosSolicitudService,
    private readonly empresas: RepositorioEmpresas,
    private readonly auditoria: AuditoriaService,
    private readonly consumo: ConsumoDeEmpresa,
  ) {}

  onModuleInit(): void {
    this.consumo.alMedirAlmacenamiento((trx) => this.repositorio.bytes(trx));
  }

  async subir(
    acceso: ContextoAcceso,
    solicitudId: string,
    archivo: ArchivoSubido | undefined,
    carga: Carga,
    origen: OrigenPeticion,
  ): Promise<string> {
    const { empresaId, usuarioId } = acceso;
    // Antes de guardar nada: permisos, estado y cupo.
    await this.db.enEmpresa(empresaId, (trx) => this.exigirCupo(trx, acceso, solicitudId, carga));
    if (!archivo) throw new ErrorValidacion('Adjunte el archivo.', 'archivo');
    const nombre = nombreSeguro(archivo.originalname);
    const revision = revisarDocumento(nombre, archivo.buffer);
    if ('rechazo' in revision) {
      await this.auditoria.registrarAparte(
        empresaId,
        this.evento(usuarioId, 'adjunto.rechazado', solicitudId, 'fallo', {
          motivo: revision.rechazo,
        }),
        origen,
      );
      throw new ErrorValidacion(revision.rechazo, 'archivo');
    }

    const id = randomUUID();
    const clave = claveTenant(empresaId, 'adjuntos', id);
    await this.almacen.guardar(clave, archivo.buffer, revision.tipo);
    try {
      await this.db.enEmpresa(empresaId, async (trx) => {
        await this.exigirCupo(trx, acceso, solicitudId, carga);
        // HU-050 CA3.
        await this.consumo.exigirEspacio(trx, archivo.buffer.length);
        const ahora = this.reloj.ahora();
        await this.repositorio.insertar(trx, empresaId, {
          id,
          solicitudId,
          requisito: carga.requisito ?? null,
          nombre,
          tipo: revision.tipo,
          tamano: archivo.buffer.length,
          clave,
          sha256: huella(archivo.buffer).toString('hex'),
          analisis: 'Pendiente',
          intentos: 0,
          sensible: carga.sensible ?? false,
          autorId: usuarioId,
          fechaCreacion: ahora,
          enviado: false,
          retiradoEn: null,
        });
        await this.auditar(trx, acceso, 'adjunto.carga', id, origen);
      });
    } catch (error) {
      // CA6: sin archivos huérfanos.
      await this.almacen.eliminar(clave);
      throw error;
    }
    return id;
  }

  /** CA5: lo que ya se envió se conserva en el historial; lo demás se borra. */
  async retirar(
    acceso: ContextoAcceso,
    solicitudId: string,
    adjuntoId: string,
    origen: OrigenPeticion,
  ): Promise<void> {
    const borrar = await this.db.enEmpresa(acceso.empresaId, async (trx) => {
      await this.propiaEditable(trx, acceso, solicitudId);
      const adjunto = await this.repositorio.buscar(trx, adjuntoId, true);
      if (!adjunto || adjunto.solicitudId !== solicitudId || adjunto.retiradoEn) {
        throw new RecursoNoEncontrado('adjunto', adjuntoId);
      }
      if (adjunto.enviado) {
        await this.repositorio.actualizar(trx, adjuntoId, { retiradoEn: this.reloj.ahora() });
      } else {
        await this.repositorio.eliminar(trx, adjuntoId);
      }
      await this.auditar(trx, acceso, 'adjunto.eliminacion', adjuntoId, origen);
      return adjunto.enviado ? null : adjunto.clave;
    });
    if (borrar) await this.almacen.eliminar(borrar);
  }

  /** HU-087 CA1 y CA3. */
  marcarSensible(
    acceso: ContextoAcceso,
    adjuntoId: string,
    sensible: boolean,
    motivo: string | undefined,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const { permitido } = await this.visible(trx, acceso, adjuntoId);
      const { esAutor, esAdministrador, solicitud, instantanea } = permitido;
      const quitaTrasEnvio = !sensible && solicitud.codigo !== null;
      if (instantanea || !(quitaTrasEnvio ? esAdministrador : esAutor || esAdministrador)) {
        throw new AccesoDenegado('adjunto', adjuntoId);
      }
      if (quitaTrasEnvio && !motivo) {
        throw new ErrorValidacion('Indique el motivo para quitar la marca.', 'motivo');
      }
      await this.repositorio.actualizar(trx, adjuntoId, { sensible });
      await this.auditar(trx, acceso, 'adjunto.sensible', adjuntoId, origen, {
        sensible,
        motivo: motivo ?? null,
      });
    });
  }

  /** CA2 y CA4: enlace de 5 minutos, solo para archivos analizados. */
  enlace(acceso: ContextoAcceso, adjuntoId: string): Promise<{ url: string; expiraEn: Date }> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const { adjunto } = await this.visible(trx, acceso, adjuntoId);
      this.exigirLimpio(adjunto);
      const token = randomBytes(32).toString('base64url');
      const ahora = this.reloj.ahora();
      const expiraEn = new Date(ahora.getTime() + ENLACE_SEG * 1000);
      await this.repositorio.guardarEnlace(
        trx,
        acceso.empresaId,
        huella(token),
        { adjuntoId, usuarioId: acceso.usuarioId, expiraEn },
        ahora,
      );
      return { url: `/api/v1/descargas/${token}`, expiraEn };
    });
  }

  async descargar(
    acceso: ContextoAcceso,
    token: string,
    origen: OrigenPeticion,
  ): Promise<{ contenido: Readable; nombre: string; tipo: string; tamano: number }> {
    const adjunto = await this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const enlace = await this.repositorio.buscarEnlace(trx, huella(token));
      if (
        !enlace ||
        enlace.usuarioId !== acceso.usuarioId ||
        this.reloj.ahora() >= enlace.expiraEn
      ) {
        throw new RecursoNoEncontrado('enlace');
      }
      // El permiso pudo cambiar desde que se emitió el enlace.
      const { adjunto } = await this.visible(trx, acceso, enlace.adjuntoId);
      this.exigirLimpio(adjunto);
      await this.auditar(trx, acceso, 'adjunto.descarga', adjunto.id, origen);
      return adjunto;
    });
    return {
      contenido: await this.almacen.leer(adjunto.clave),
      nombre: adjunto.nombre,
      tipo: adjunto.tipo,
      tamano: adjunto.tamano,
    };
  }

  /** CA4: si el análisis no está disponible, el archivo queda pendiente y se reintenta. */
  async analizarPendientes(): Promise<void> {
    for (const { id: empresaId } of await this.empresasIds()) {
      const ahora = this.reloj.ahora();
      const pendientes = await this.db.enEmpresa(empresaId, (trx) =>
        this.repositorio.reclamarPendientes(trx, ahora, this.sumar(ahora, RESERVA_SEG), LOTE),
      );
      for (const adjunto of pendientes) await this.analizar(empresaId, adjunto);
    }
  }

  async resumenCola(): Promise<{ pendientes: number; fallidos: number }> {
    const total = { pendientes: 0, fallidos: 0 };
    for (const { id } of await this.empresasIds()) {
      const parcial = await this.db.enEmpresa(id, (trx) => this.repositorio.resumenCola(trx));
      total.pendientes += parcial.pendientes;
      total.fallidos += parcial.fallidos;
    }
    return total;
  }

  private async analizar(empresaId: string, adjunto: Adjunto): Promise<void> {
    let veredicto: Veredicto;
    try {
      veredicto = await this.antivirus.analizar(
        await buffer(await this.almacen.leer(adjunto.clave)),
      );
    } catch (error) {
      const intentos = adjunto.intentos + 1;
      const espera = Math.min(30 * 2 ** (intentos - 1), ESPERA_MAXIMA_SEG);
      await this.db.enEmpresa(empresaId, (trx) =>
        this.repositorio.actualizar(trx, adjunto.id, {
          intentos,
          proximoAnalisis: this.sumar(this.reloj.ahora(), espera),
        }),
      );
      this.registro.escribir('aviso', 'Análisis antimalware no disponible', {
        adjuntoId: adjunto.id,
        intentos,
        tipo: (error as Error).name,
      });
      return;
    }
    await this.db.enEmpresa(empresaId, async (trx) => {
      await this.repositorio.actualizar(trx, adjunto.id, { analisis: veredicto });
      if (veredicto === 'Infectado') {
        await this.auditoria.registrar(
          trx,
          empresaId,
          this.evento(null, 'adjunto.rechazado', adjunto.id, 'fallo', { motivo: 'antimalware' }),
          { correlacionId: randomUUID(), ip: null },
        );
      }
    });
    // El contenido infectado no se conserva; queda el registro.
    if (veredicto === 'Infectado') await this.almacen.eliminar(adjunto.clave);
  }

  /** El adjunto, solo si la persona puede verlo; si no, no existe (HU-087 CA5). */
  private async visible(
    trx: Transaccion,
    acceso: ContextoAcceso,
    adjuntoId: string,
  ): Promise<{ adjunto: Adjunto; permitido: Permitido }> {
    const adjunto = await this.repositorio.buscar(trx, adjuntoId);
    if (!adjunto) throw new RecursoNoEncontrado('adjunto', adjuntoId);
    let permitido: Permitido;
    try {
      permitido = await this.permisos.cargar(trx, acceso, adjunto.solicitudId);
    } catch (error) {
      if (error instanceof RecursoNoEncontrado) {
        throw new RecursoNoEncontrado('adjunto', adjuntoId);
      }
      throw error;
    }
    if (!this.permisos.veAdjunto(acceso, permitido, adjunto)) {
      throw new RecursoNoEncontrado('adjunto', adjuntoId);
    }
    return { adjunto, permitido };
  }

  private async propiaEditable(
    trx: Transaccion,
    acceso: ContextoAcceso,
    solicitudId: string,
  ): Promise<Solicitud> {
    const { solicitud, esAutor } = await this.permisos.cargar(trx, acceso, solicitudId, true);
    if (!esAutor) throw new AccesoDenegado('solicitud', solicitudId);
    if (!editable(solicitud.estado)) throw estadoNoPermite(solicitud.estado);
    return solicitud;
  }

  private async exigirCupo(
    trx: Transaccion,
    acceso: ContextoAcceso,
    solicitudId: string,
    { requisito }: Carga,
  ): Promise<void> {
    const solicitud = await this.propiaEditable(trx, acceso, solicitudId);
    const vigentes = (await this.repositorio.deSolicitud(trx, solicitudId)).filter(
      (a) => !a.retiradoEn && a.analisis !== 'Infectado',
    );
    if (vigentes.length >= MAXIMO_ADJUNTOS) {
      throw new ErrorValidacion(`Se admiten hasta ${MAXIMO_ADJUNTOS} adjuntos.`, 'archivo');
    }
    if (!requisito) return;
    const tipo = await this.tipos.buscar(trx, solicitud.tipoId);
    const formulario = await this.tipos.formulario(
      trx,
      solicitud.tipoId,
      solicitud.tipoVersion ?? (tipo?.versionActual as number),
    );
    if (!formulario.adjuntos.some((a) => a.id === requisito)) {
      throw new ErrorValidacion('El tipo no pide ese adjunto.', 'requisito');
    }
  }

  private exigirLimpio(adjunto: Adjunto): void {
    if (adjunto.analisis !== 'Limpio') {
      throw new Conflicto(
        'ARCHIVO_NO_DISPONIBLE',
        adjunto.analisis === 'Pendiente'
          ? 'El archivo todavía está en análisis.'
          : 'El archivo no superó el análisis antimalware.',
      );
    }
  }

  private empresasIds() {
    return this.db.comoPlataforma((trx) => this.empresas.ids(trx));
  }

  private sumar(fecha: Date, segundos: number): Date {
    return new Date(fecha.getTime() + segundos * 1000);
  }

  private evento(
    usuarioId: string | null,
    accion: Accion,
    id: string,
    resultado: Resultado,
    detalle?: Detalle,
  ) {
    return { usuarioId, accion, entidad: 'adjunto', entidadId: id, resultado, detalle };
  }

  private auditar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    accion: Accion,
    id: string,
    origen: OrigenPeticion,
    detalle?: Detalle,
  ): Promise<void> {
    return this.auditoria.registrar(
      trx,
      acceso.empresaId,
      this.evento(acceso.usuarioId, accion, id, 'exito', detalle),
      origen,
    );
  }
}
