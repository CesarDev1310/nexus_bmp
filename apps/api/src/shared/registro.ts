import { Injectable, type LoggerService } from '@nestjs/common';

export type Nivel = 'info' | 'aviso' | 'error' | 'alerta';

/** Destino de los registros. En producción, la salida estándar que recoge el recolector. */
export abstract class SalidaRegistro {
  abstract escribir(linea: string): void;
}

export class SalidaEstandar extends SalidaRegistro {
  escribir(linea: string): void {
    process.stdout.write(`${linea}\n`);
  }
}

/**
 * Registros estructurados, una línea JSON por evento (HU-075 CA1). Solo se escriben campos
 * elegidos por el código: nunca cuerpos de petición, cabeceras ni datos personales.
 */
@Injectable()
export class Registro {
  constructor(private readonly salida: SalidaRegistro) {}

  escribir(nivel: Nivel, mensaje: string, campos: Record<string, unknown> = {}): void {
    this.salida.escribir(
      JSON.stringify({ fecha: new Date().toISOString(), nivel, mensaje, ...campos }),
    );
  }
}

/** Adapta los mensajes internos de NestJS al mismo formato. */
export class RegistroNest implements LoggerService {
  private readonly registro = new Registro(new SalidaEstandar());

  log(mensaje: unknown, contexto?: string): void {
    this.registro.escribir('info', String(mensaje), { contexto });
  }

  warn(mensaje: unknown, contexto?: string): void {
    this.registro.escribir('aviso', String(mensaje), { contexto });
  }

  error(mensaje: unknown, traza?: string, contexto?: string): void {
    this.registro.escribir('error', String(mensaje), { contexto, traza });
  }
}
