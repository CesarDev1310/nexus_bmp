import { connect } from 'node:net';
import type { Configuracion } from './configuracion';

export type Veredicto = 'Limpio' | 'Infectado';

/** Análisis antimalware (HU-034 CA4). Falla si el servicio no está disponible. */
export abstract class Antivirus {
  abstract analizar(contenido: Buffer): Promise<Veredicto>;
}

const TROZO = 64 * 1024;
const ESPERA_MS = 30_000;

/** Protocolo INSTREAM de clamd: bloques con su longitud y un bloque vacío al final. */
export class AntivirusClamav extends Antivirus {
  constructor(
    private readonly host: string,
    private readonly puerto: number,
  ) {
    super();
  }

  analizar(contenido: Buffer): Promise<Veredicto> {
    return new Promise((resolver, rechazar) => {
      const conexion = connect({ host: this.host, port: this.puerto });
      let respuesta = '';
      conexion.setTimeout(ESPERA_MS, () => conexion.destroy(new Error('antivirus sin respuesta')));
      conexion.on('error', rechazar);
      conexion.on('data', (datos) => (respuesta += datos.toString('utf8')));
      conexion.on('close', () => {
        if (/stream: OK/.test(respuesta)) resolver('Limpio');
        else if (/FOUND/.test(respuesta)) resolver('Infectado');
        else rechazar(new Error('antivirus no pudo analizar el archivo'));
      });
      conexion.on('connect', () => {
        conexion.write('zINSTREAM\0');
        for (let i = 0; i < contenido.length; i += TROZO) {
          const bloque = contenido.subarray(i, i + TROZO);
          const largo = Buffer.alloc(4);
          largo.writeUInt32BE(bloque.length);
          conexion.write(largo);
          conexion.write(bloque);
        }
        conexion.write(Buffer.alloc(4));
      });
    });
  }
}

/** Solo desarrollo y pruebas: reconoce el archivo de prueba EICAR. */
export class AntivirusSimulado extends Antivirus {
  analizar(contenido: Buffer): Promise<Veredicto> {
    const eicar = contenido.includes('EICAR-STANDARD-ANTIVIRUS-TEST-FILE');
    return Promise.resolve(eicar ? 'Infectado' : 'Limpio');
  }
}

export function crearAntivirus({ antivirus }: Configuracion): Antivirus {
  return antivirus.modo === 'clamav'
    ? new AntivirusClamav(antivirus.host, antivirus.puerto)
    : new AntivirusSimulado();
}
