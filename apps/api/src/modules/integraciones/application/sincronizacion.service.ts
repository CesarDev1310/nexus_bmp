/**
 * HU-049 CA2: los plazos de tareas y aprobaciones como eventos de calendario, y los avisos de la
 * empresa enviados desde su cuenta conectada.
 *
 * El calendario se concilia: se compara lo que debería haber con lo que ya se creó. Lo que falle
 * se vuelve a intentar en la siguiente vuelta, sin duplicar.
 */
import { createHash } from 'node:crypto';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { TenantDb } from '../../../shared/base-de-datos';
import { diaEn } from '../../../shared/fechas';
import { Reloj } from '../../../shared/reloj';
import { Planificador } from '../../../shared/tareas';
import { CorreoService, type CorreoPendiente } from '../../correo';
import { RepositorioEmpresas } from '../../empresas';
import { PlazosService } from '../../solicitudes';
import { TareasService } from '../../tareas';
import { BitacoraService } from './bitacora.service';
import { OficinaService } from './oficina.service';
import {
  type EventoDeDia,
  FalloDelProveedor,
  ProveedoresOficina,
  type ProveedorOficina,
} from './proveedor-oficina';
import { type Conexion, type EventoExterno, RepositorioOficina } from './repositorio-oficina';

/** Cambios de calendario por empresa en cada vuelta. */
const LOTE = 50;

interface Deseado extends EventoDeDia {
  clave: string;
}

const huellaDe = ({ titulo, dia }: EventoDeDia) =>
  createHash('sha256').update(`${dia} ${titulo}`).digest('hex');

@Injectable()
export class SincronizacionService implements OnModuleInit {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioOficina,
    private readonly empresas: RepositorioEmpresas,
    private readonly proveedores: ProveedoresOficina,
    private readonly oficina: OficinaService,
    private readonly tareas: TareasService,
    private readonly plazos: PlazosService,
    private readonly bitacora: BitacoraService,
    private readonly correo: CorreoService,
    private readonly planificador: Planificador,
  ) {}

  onModuleInit(): void {
    this.planificador.registrar({
      nombre: 'calendario-oficina',
      ejecutar: () => this.sincronizar(),
    });
    this.correo.registrarRuta((mensaje) => this.enviar(mensaje));
  }

  async sincronizar(): Promise<void> {
    const activas = (await this.db.comoPlataforma((trx) => this.empresas.ids(trx))).filter(
      (e) => e.estado === 'Activa',
    );
    for (const { id } of activas) await this.sincronizarEmpresa(id);
  }

  private async sincronizarEmpresa(empresaId: string): Promise<void> {
    const trabajo = await this.db.enEmpresa(empresaId, async (trx) => {
      const conexion = await this.repositorio.conexion(trx);
      const empresa = await this.empresas.detalle(trx, empresaId);
      if (!conexion?.calendario || !empresa) return null;
      const deseados: Deseado[] = [];
      if (empresa.modulos.includes('tareas')) {
        for (const t of await this.tareas.abiertasConPlazo(trx)) {
          deseados.push({
            clave: `tarea:${t.id}`,
            titulo: `Tarea: ${t.titulo}`,
            dia: t.fechaLimite,
          });
        }
      }
      if (empresa.modulos.includes('solicitudes')) {
        for (const p of await this.plazos.conVencimiento(trx)) {
          deseados.push({
            clave: `etapa:${p.etapaId}`,
            titulo: `Aprobación pendiente: ${p.codigo}`,
            dia: diaEn(empresa.zonaHoraria, p.venceEn),
          });
        }
      }
      return { conexion, deseados, creados: await this.repositorio.eventos(trx) };
    });
    if (!trabajo) return;

    const { conexion, deseados, creados } = trabajo;
    const existentes = new Map(creados.map((e) => [e.clave, e]));
    const guardar = deseados.filter((d) => existentes.get(d.clave)?.huella !== huellaDe(d));
    const vigentes = new Set(deseados.map((d) => d.clave));
    const sobran = creados.filter((e) => !vigentes.has(e.clave));
    if (guardar.length === 0 && sobran.length === 0) return;

    const proveedor = this.proveedores.de(conexion.proveedor);
    if (!proveedor.disponible) return;
    await this.conAcceso(empresaId, conexion, async (acceso) => {
      for (const deseado of guardar.slice(0, LOTE)) {
        await this.guardar(empresaId, proveedor, acceso, deseado, existentes.get(deseado.clave));
      }
      for (const sobrante of sobran.slice(0, LOTE)) {
        await proveedor.borrarEvento(acceso, sobrante.externoId);
        await this.db.enEmpresa(empresaId, (trx) =>
          this.repositorio.quitarEvento(trx, sobrante.clave),
        );
        await this.anotar(empresaId, 'calendario: quitar evento', null);
      }
    });
  }

  private async guardar(
    empresaId: string,
    proveedor: ProveedorOficina,
    acceso: string,
    deseado: Deseado,
    existente: EventoExterno | undefined,
  ): Promise<void> {
    const externoId = await proveedor.guardarEvento(acceso, existente?.externoId ?? null, deseado);
    await this.db.enEmpresa(empresaId, (trx) =>
      this.repositorio.guardarEvento(trx, empresaId, {
        clave: deseado.clave,
        externoId,
        huella: huellaDe(deseado),
      }),
    );
    const operacion = existente ? 'actualizar' : 'crear';
    await this.anotar(empresaId, `calendario: ${operacion} evento`, null);
  }

  /** Verdadero si el mensaje salió por la cuenta conectada de su empresa. */
  private async enviar(mensaje: CorreoPendiente): Promise<boolean> {
    const { empresaId } = mensaje;
    // Los de cuenta y seguridad salen siempre por la plataforma.
    if (!empresaId || !mensaje.operativo) return false;
    const conexion = await this.db.enEmpresa(empresaId, (trx) => this.repositorio.conexion(trx));
    if (!conexion?.correo) return false;
    const proveedor = this.proveedores.de(conexion.proveedor);
    if (!proveedor.disponible) return false;
    return this.conAcceso(empresaId, conexion, async (acceso) => {
      await proveedor.enviarCorreo(acceso, mensaje);
      await this.anotar(empresaId, 'correo: enviar', null);
    });
  }

  /** Falso si el proveedor falló: queda anotado y el correo sale por la plataforma. */
  private async conAcceso(
    empresaId: string,
    conexion: Conexion,
    accion: (acceso: string) => Promise<void>,
  ): Promise<boolean> {
    try {
      await accion(await this.oficina.accesoVigente(empresaId, conexion));
    } catch (error) {
      if (!(error instanceof FalloDelProveedor)) throw error;
      await this.anotar(empresaId, `${conexion.proveedor}: fallo`, error);
      await this.db.enEmpresa(empresaId, (trx) => this.repositorio.anotarError(trx, error.codigo));
      return false;
    }
    if (conexion.ultimoError) {
      await this.db.enEmpresa(empresaId, (trx) => this.repositorio.anotarError(trx, null));
    }
    return true;
  }

  private anotar(
    empresaId: string,
    operacion: string,
    fallo: FalloDelProveedor | null,
  ): Promise<void> {
    return this.bitacora.anotar(empresaId, {
      credencialId: null,
      webhookId: null,
      operacion,
      resultado: fallo?.estado ?? null,
      exito: !fallo,
      error: fallo?.codigo ?? null,
    });
  }
}
