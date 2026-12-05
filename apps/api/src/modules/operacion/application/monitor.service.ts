import { Injectable, type OnModuleInit } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import { TenantDb } from '../../../shared/base-de-datos';
import { CONFIGURACION, type Configuracion } from '../../../shared/configuracion';
import { Registro } from '../../../shared/registro';
import { Reloj } from '../../../shared/reloj';
import { Planificador } from '../../../shared/tareas';
import { CorreoService, type ResumenCola } from '../../correo';
import {
  anotar,
  evaluarAlertas,
  type Minuto,
  minutoVacio,
  p95,
  tasaError,
  type TipoAlerta,
} from '../domain/metricas';
import { RepositorioAlertas } from './repositorio-alertas';

const MINUTOS_CONSERVADOS = 60;

const DESCRIPCION: Record<TipoAlerta, string> = {
  errores_5xx: 'Errores 5xx por encima del 2 % durante 5 minutos.',
  latencia_p95: 'Latencia p95 por encima de 3 s durante 5 minutos.',
};

export interface ResumenMetricas {
  ventanaMinutos: number;
  peticiones: number;
  errores5xx: number;
  tasaError: number;
  p95Ms: number;
  /** Proporción de peticiones sin error del servidor en la ventana. */
  disponibilidad: number;
  colas: Record<string, ResumenCola>;
}

/**
 * Métricas de esta instancia (HU-075). El recolector central las agrega entre instancias; aquí
 * no hay estado que afecte al comportamiento de la aplicación (HU-076 CA2).
 */
@Injectable()
export class MonitorService implements OnModuleInit {
  private historial: Minuto[] = [];
  private readonly colas = new Map<string, () => Promise<ResumenCola>>();
  private readonly activas = new Set<TipoAlerta>();

  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly registro: Registro,
    private readonly planificador: Planificador,
    private readonly correo: CorreoService,
    private readonly alertas: RepositorioAlertas,
    @Inject(CONFIGURACION) private readonly configuracion: Configuracion,
  ) {}

  onModuleInit(): void {
    this.registrarCola('correo', () => this.correo.resumen());
    this.planificador.registrar({ nombre: 'alertas', ejecutar: () => this.evaluar() });
  }

  /** Las colas de otros módulos se informan registrándose aquí. */
  registrarCola(nombre: string, resumen: () => Promise<ResumenCola>): void {
    this.colas.set(nombre, resumen);
  }

  anotar(duracionMs: number, estado: number): void {
    const minuto = this.minutoActual();
    let destino = this.historial[this.historial.length - 1];
    if (!destino || destino.minuto !== minuto) {
      destino = minutoVacio(minuto);
      this.historial.push(destino);
      this.historial = this.historial.filter((m) => m.minuto > minuto - MINUTOS_CONSERVADOS);
    }
    anotar(destino, duracionMs, estado);
  }

  async resumen(ventanaMinutos = 5): Promise<ResumenMetricas> {
    const desde = this.minutoActual() - ventanaMinutos;
    const ventana = this.historial.filter((m) => m.minuto > desde);
    const tasa = tasaError(ventana);
    const colas: Record<string, ResumenCola> = {};
    for (const [nombre, resumen] of this.colas) colas[nombre] = await resumen();
    return {
      ventanaMinutos,
      peticiones: ventana.reduce((suma, m) => suma + m.total, 0),
      errores5xx: ventana.reduce((suma, m) => suma + m.errores, 0),
      tasaError: tasa,
      p95Ms: p95(ventana),
      disponibilidad: 1 - tasa,
      colas,
    };
  }

  /** Genera una alerta al empezar cada condición, no en cada vuelta. */
  async evaluar(): Promise<void> {
    const minuto = this.minutoActual();
    const vigentes = evaluarAlertas(this.historial, minuto);
    for (const tipo of this.activas) if (!vigentes.includes(tipo)) this.activas.delete(tipo);
    for (const tipo of vigentes) {
      if (this.activas.has(tipo)) continue;
      this.activas.add(tipo);
      await this.alertar(tipo, DESCRIPCION[tipo], `${tipo}:${minuto}`);
    }
  }

  async alertar(tipo: string, detalle: string, clave: string): Promise<void> {
    this.registro.escribir('alerta', detalle, { tipo });
    const ahora = this.reloj.ahora();
    await this.db.sinEmpresa(async (trx) => {
      await this.alertas.insertar(trx, tipo, detalle, ahora);
      await this.correo.encolar(trx, {
        claveEvento: `alerta:${clave}`,
        empresaId: null,
        operativo: false,
        destinatario: this.configuracion.correo.alertas,
        asunto: `NEXUS: alerta de operación (${tipo})`,
        texto: detalle,
      });
    });
  }

  private minutoActual(): number {
    return Math.floor(this.reloj.ahora().getTime() / 60000);
  }
}
