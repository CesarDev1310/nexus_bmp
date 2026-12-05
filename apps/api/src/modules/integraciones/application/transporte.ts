/** El envío no llegó a tener respuesta. `codigo` es seguro de guardar y mostrar. */
export class FalloDeEnvio extends Error {
  constructor(readonly codigo: string) {
    super(codigo);
  }
}

/** Puerto de salida de los webhooks. Devuelve el estado HTTP del destino. */
export abstract class TransporteWebhook {
  abstract enviar(url: string, cabeceras: Record<string, string>, cuerpo: string): Promise<number>;
}
