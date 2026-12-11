/** HU-044 CA5: el proveedor de IA es un detalle detrás de este puerto. */
import type { PeticionIA, SalidaIA } from '../domain/prompt';

/** El proveedor falló o no respondió. `codigo` es seguro de guardar y mostrar. */
export class FalloDelModelo extends Error {
  constructor(
    readonly codigo: string,
    readonly estado: number | null = null,
  ) {
    super(codigo);
  }
}

export abstract class ProveedorIA {
  abstract readonly id: 'simulado' | 'anthropic' | 'ninguno';
  abstract readonly nombre: string;
  abstract readonly modelo: string;
  /** Falso mientras no hay un proveedor configurado. */
  abstract readonly disponible: boolean;
  /** Verdadero si no es un modelo real: la web lo avisa. */
  abstract readonly demostracion: boolean;

  /**
   * Recibe las reglas y los datos por separado (ver `domain/prompt`). No se le entrega nada que
   * identifique a la persona ni a la empresa: solo el pedido y los registros autorizados.
   */
  abstract responder(peticion: PeticionIA): Promise<SalidaIA>;
}
