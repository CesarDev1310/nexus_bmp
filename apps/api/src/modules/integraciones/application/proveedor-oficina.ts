/** Puerto hacia Microsoft 365 y Google Workspace (HU-049). */
export const PROVEEDORES_OFICINA = ['microsoft', 'google'] as const;
export type IdProveedor = (typeof PROVEEDORES_OFICINA)[number];

export interface Capacidades {
  calendario: boolean;
  correo: boolean;
}

export interface Tokens {
  acceso: string;
  refresco: string;
  /** Milisegundos desde la época. */
  vence: number;
}

export interface EventoDeDia {
  titulo: string;
  /** Día completo `AAAA-MM-DD`. */
  dia: string;
}

/** El proveedor rechazó o no respondió. `codigo` es seguro de guardar y mostrar. */
export class FalloDelProveedor extends Error {
  constructor(
    readonly codigo: string,
    readonly estado: number | null = null,
  ) {
    super(codigo);
  }
}

export abstract class ProveedorOficina {
  abstract readonly id: IdProveedor;
  abstract readonly nombre: string;
  /** Falso mientras no se registre la aplicación OAuth en el proveedor. */
  abstract readonly disponible: boolean;
  /** Falso en los proveedores que no ofrecen revocar un token. */
  abstract readonly revocable: boolean;

  /** CA1: pide solo los permisos de las capacidades elegidas. */
  abstract urlDeAutorizacion(
    estado: string,
    reto: string,
    redireccion: string,
    capacidades: Capacidades,
  ): string;
  abstract canjear(
    codigo: string,
    verificador: string,
    redireccion: string,
  ): Promise<{ tokens: Tokens; cuenta: string }>;
  abstract renovar(refresco: string): Promise<Tokens>;
  abstract revocar(refresco: string): Promise<void>;

  /** Crea o actualiza; devuelve el identificador del proveedor. */
  abstract guardarEvento(
    acceso: string,
    externoId: string | null,
    evento: EventoDeDia,
  ): Promise<string>;
  abstract borrarEvento(acceso: string, externoId: string): Promise<void>;
  abstract enviarCorreo(
    acceso: string,
    mensaje: { destinatario: string; asunto: string; texto: string },
  ): Promise<void>;
}

export abstract class ProveedoresOficina {
  abstract de(id: IdProveedor): ProveedorOficina;
  abstract todos(): ProveedorOficina[];
}
