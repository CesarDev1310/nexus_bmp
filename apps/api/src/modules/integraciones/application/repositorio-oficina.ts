import type { Transaccion } from '../../../shared/base-de-datos';
import type { Capacidades, IdProveedor } from './proveedor-oficina';

export interface Conexion extends Capacidades {
  proveedor: IdProveedor;
  cuenta: string;
  tokens: Buffer;
  fechaConexion: Date;
  ultimoError: string | null;
}

export interface Autorizacion extends Capacidades {
  proveedor: IdProveedor;
  verificador: Buffer;
  usuarioId: string;
  vence: Date;
}

export interface EventoExterno {
  clave: string;
  externoId: string;
  huella: string;
}

export abstract class RepositorioOficina {
  abstract conexion(trx: Transaccion, bloquear?: boolean): Promise<Conexion | null>;
  /** Reemplaza la anterior, si había. */
  abstract conectar(
    trx: Transaccion,
    empresaId: string,
    conexion: Conexion,
    actorId: string,
  ): Promise<void>;
  abstract guardarTokens(trx: Transaccion, tokens: Buffer): Promise<void>;
  abstract anotarError(trx: Transaccion, error: string | null): Promise<void>;
  /** Borra la conexión y la correspondencia de eventos. */
  abstract desconectar(trx: Transaccion): Promise<void>;

  abstract guardarAutorizacion(
    trx: Transaccion,
    empresaId: string,
    estado: string,
    autorizacion: Autorizacion,
  ): Promise<void>;
  /** La entrega una sola vez. */
  abstract consumirAutorizacion(trx: Transaccion, estado: string): Promise<Autorizacion | null>;

  abstract eventos(trx: Transaccion): Promise<EventoExterno[]>;
  abstract guardarEvento(trx: Transaccion, empresaId: string, evento: EventoExterno): Promise<void>;
  abstract quitarEvento(trx: Transaccion, clave: string): Promise<void>;
}
