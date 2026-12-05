import {
  Inject,
  Injectable,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { CONFIGURACION, type Configuracion } from './configuracion';
import { Registro } from './registro';

export interface Tarea {
  nombre: string;
  ejecutar(): Promise<unknown>;
}

/**
 * Trabajos periódicos (HU-076 CA3). Cada tarea debe ser segura con varias instancias a la vez:
 * reclaman filas en la base o escriben con condiciones, nunca con estado en memoria.
 */
@Injectable()
export class Planificador implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly tareas: Tarea[] = [];
  private temporizador?: NodeJS.Timeout;
  private enCurso?: Promise<void>;

  constructor(
    @Inject(CONFIGURACION) private readonly configuracion: Configuracion,
    private readonly registro: Registro,
  ) {}

  registrar(tarea: Tarea): void {
    this.tareas.push(tarea);
  }

  /** Ejecuta todas las tareas una vez, en orden de registro. */
  async ejecutarTodas(): Promise<void> {
    for (const tarea of this.tareas) {
      try {
        await tarea.ejecutar();
      } catch (error) {
        this.registro.escribir('error', 'Falló una tarea programada', {
          tarea: tarea.nombre,
          tipo: error instanceof Error ? error.name : typeof error,
        });
      }
    }
  }

  onApplicationBootstrap(): void {
    if (!this.configuracion.tareas.activas) return;
    this.temporizador = setInterval(() => {
      // Sin solapar: si la vuelta anterior no terminó, esta se omite.
      this.enCurso ??= this.ejecutarTodas().finally(() => (this.enCurso = undefined));
    }, this.configuracion.tareas.intervaloSeg * 1000);
    this.temporizador.unref();
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.temporizador);
    await this.enCurso;
  }
}
