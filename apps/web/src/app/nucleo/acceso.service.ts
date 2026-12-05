import { effect, inject, Injectable, signal, untracked } from '@angular/core';
import { SesionService } from '../sesion/sesion.service';
import { Api } from './api';

export type Modulo =
  | 'configuracion'
  | 'solicitudes'
  | 'compras'
  | 'inventario'
  | 'gastos'
  | 'documentos'
  | 'tareas'
  | 'reportes'
  | 'auditoria';

export type Operacion = 'consultar' | 'crear' | 'editar' | 'aprobar' | 'eliminar' | 'exportar';
export type Alcance = 'propios' | 'area' | 'empresa';

export interface MiAcceso {
  modulos: Modulo[];
  /** Clave `modulo.operacion`. */
  permisos: Partial<Record<string, Alcance>>;
  especiales: string[];
  auditorPuro: boolean;
}

export interface Empresa {
  id: string;
  razonSocial: string;
  nombreComercial: string;
  identificadorTributario: string;
  pais: string;
  direccion: string;
  moneda: string;
  zonaHoraria: string;
  correoContacto: string;
  telefonoContacto: string;
  version: number;
  estado: 'Activa' | 'Suspendida' | 'Desactivada';
  modulos: Modulo[];
  formatoFecha: 'DD/MM/YYYY' | 'YYYY-MM-DD' | 'MM/DD/YYYY';
  idioma: string;
  prefijoSolicitud: string;
  prefijoOrden: string;
  toleranciaOrdenes: string;
  aprobadorRespaldoId: string | null;
  tieneLogo: boolean;
}

/**
 * Qué puede la persona en sesión. Solo decide qué mostrar: quien autoriza es el servidor.
 */
@Injectable({ providedIn: 'root' })
export class AccesoService {
  private readonly api = inject(Api);
  private readonly sesion = inject(SesionService);

  readonly acceso = signal<MiAcceso | null>(null);
  readonly empresa = signal<Empresa | null>(null);

  private carga: { usuarioId: string; promesa: Promise<void> } | null = null;

  constructor() {
    // Al cambiar de persona se olvida lo de la anterior.
    effect(() => {
      const usuarioId = this.sesion.sesion()?.usuario.id;
      untracked(() => {
        if (this.carga && this.carga.usuarioId !== usuarioId) this.limpiar();
      });
    });
  }

  cargar(): Promise<void> {
    const sesion = this.sesion.sesion();
    if (!sesion || sesion.esPlataforma) return Promise.resolve();
    const usuarioId = sesion.usuario.id;
    if (this.carga?.usuarioId !== usuarioId) {
      const promesa = this.recargar().catch((error: unknown) => {
        this.carga = null;
        throw error;
      });
      this.carga = { usuarioId, promesa };
    }
    return this.carga.promesa;
  }

  async recargar(): Promise<void> {
    const [acceso, empresa] = await Promise.all([
      this.api.get<MiAcceso>('/mi-acceso'),
      this.api.get<Empresa>('/empresa'),
    ]);
    this.acceso.set(acceso);
    this.empresa.set(empresa);
  }

  tiene(modulo: Modulo): boolean {
    return this.acceso()?.modulos.includes(modulo) ?? false;
  }

  puede(modulo: Modulo, operacion: Operacion = 'consultar'): boolean {
    return this.tiene(modulo) && !!this.acceso()?.permisos[`${modulo}.${operacion}`];
  }

  /** Los presupuestos son por área: con alcance propio no hay ninguno que ver (HU-033). */
  vePresupuestos(): boolean {
    const alcance = this.acceso()?.permisos['gastos.consultar'];
    return this.tiene('gastos') && (alcance === 'area' || alcance === 'empresa');
  }

  private limpiar(): void {
    this.carga = null;
    this.acceso.set(null);
    this.empresa.set(null);
  }
}
