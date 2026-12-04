import { type Mensaje, ProveedorCorreo } from '../../src/modules/correo';
import { SalidaRegistro } from '../../src/shared/registro';

export class CorreoFalso extends ProveedorCorreo {
  readonly enviados: Mensaje[] = [];
  /** Intentos de envío por destinatario, incluidos los fallidos. */
  private readonly intentos = new Map<string, number>();
  caido = false;

  enviar(mensaje: Mensaje): Promise<void> {
    this.intentos.set(mensaje.destinatario, this.intentosPara(mensaje.destinatario) + 1);
    if (this.caido) {
      return Promise.reject(Object.assign(new Error('proveedor caído'), { code: 'ECONNREFUSED' }));
    }
    const { destinatario, asunto, texto } = mensaje;
    this.enviados.push({ destinatario, asunto, texto });
    return Promise.resolve();
  }

  intentosPara(destinatario: string): number {
    return this.intentos.get(destinatario) ?? 0;
  }

  para(destinatario: string): Mensaje[] {
    return this.enviados.filter((m) => m.destinatario === destinatario);
  }
}

export class RegistroEnMemoria extends SalidaRegistro {
  readonly lineas: string[] = [];

  escribir(linea: string): void {
    this.lineas.push(linea);
  }
}
