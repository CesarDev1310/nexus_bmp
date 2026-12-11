import { FalloDelModelo, ProveedorIA } from '../application/proveedor-ia';
import {
  instrucciones,
  leerSalida,
  mensajeDeUsuario,
  type PeticionIA,
  type SalidaIA,
} from '../domain/prompt';
import type { Configuracion } from '../../../shared/configuracion';

const aprox = (texto: string): number => Math.ceil(texto.length / 4);

/**
 * Sin modelo: arma la respuesta con los propios registros, de forma determinista. Sirve para
 * desarrollo, pruebas y demostraciones, y deja claro en la web que no es un modelo real.
 */
export class ProveedorSimulado extends ProveedorIA {
  readonly id = 'simulado' as const;
  readonly nombre = 'Simulador local (sin modelo)';
  readonly modelo = 'extractivo-v1';
  readonly disponible = true;
  readonly demostracion = true;

  responder(peticion: PeticionIA): Promise<SalidaIA> {
    const usados = peticion.fragmentos.slice(0, 3);
    const lineas = usados.map(
      (f) => `[${f.n}] ${f.titulo}${f.texto ? `: ${f.texto.slice(0, 240)}` : ''}`,
    );
    const texto =
      peticion.tarea === 'resumir'
        ? `Resumen de demostración (sin modelo): ${lineas.join(' ')}`
        : `Encontré ${peticion.fragmentos.length} registro(s) relacionado(s). ${lineas.join(' ')}`;
    return Promise.resolve({
      texto,
      citas: usados.map((f) => f.n),
      suficiente: usados.length > 0,
      modelo: this.modelo,
      tokensEntrada: aprox(instrucciones(peticion.tarea) + mensajeDeUsuario(peticion)),
      tokensSalida: aprox(texto),
    });
  }
}

/** Sin proveedor contratado: el asistente se declara no disponible. */
export class ProveedorNinguno extends ProveedorIA {
  readonly id = 'ninguno' as const;
  readonly nombre = 'Sin proveedor';
  readonly modelo = 'ninguno';
  readonly disponible = false;
  readonly demostracion = false;

  responder(): Promise<SalidaIA> {
    return Promise.reject(new FalloDelModelo('SIN_PROVEEDOR'));
  }
}

const VERSION_API = '2023-06-01';
const ESPERA_MS = 30_000;

/**
 * API de mensajes de Anthropic. La clave sale del gestor de secretos y no se registra. Los datos
 * viajan solo por el cuerpo de la petición; el uso para entrenar se excluye por contrato con el
 * proveedor, no por este código (ver docs/verificaciones-diferidas.md).
 */
export class ProveedorAnthropic extends ProveedorIA {
  readonly id = 'anthropic' as const;
  readonly nombre = 'Anthropic';
  readonly disponible = true;
  readonly demostracion = false;

  constructor(
    readonly modelo: string,
    private readonly claveApi: string,
    private readonly urlApi: string,
  ) {
    super();
  }

  async responder(peticion: PeticionIA): Promise<SalidaIA> {
    let respuesta: Response;
    try {
      respuesta = await fetch(`${this.urlApi}/v1/messages`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': this.claveApi,
          'anthropic-version': VERSION_API,
        },
        body: JSON.stringify({
          model: this.modelo,
          max_tokens: peticion.maximoTokens,
          system: instrucciones(peticion.tarea),
          messages: [{ role: 'user', content: mensajeDeUsuario(peticion) }],
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(ESPERA_MS),
      });
    } catch (error) {
      const agotado = error instanceof Error && error.name === 'TimeoutError';
      throw new FalloDelModelo(agotado ? 'TIEMPO_AGOTADO' : 'SIN_CONEXION');
    }
    if (!respuesta.ok) {
      throw new FalloDelModelo(
        respuesta.status === 429 ? 'LIMITE_DEL_PROVEEDOR' : 'RECHAZADO_POR_EL_PROVEEDOR',
        respuesta.status,
      );
    }
    const cuerpo = (await respuesta.json().catch(() => null)) as {
      model?: string;
      content?: { type: string; text?: string }[];
      usage?: { input_tokens?: number; output_tokens?: number };
    } | null;
    const texto = cuerpo?.content?.find((c) => c.type === 'text')?.text ?? '';
    const salida = leerSalida(texto);
    return {
      texto: salida?.respuesta ?? '',
      citas: (salida?.citas ?? []).filter((n): n is number => typeof n === 'number'),
      // Una salida que no cumple el formato no se toma por respuesta.
      suficiente: salida?.suficiente ?? false,
      modelo: cuerpo?.model ?? this.modelo,
      tokensEntrada: cuerpo?.usage?.input_tokens ?? 0,
      tokensSalida: cuerpo?.usage?.output_tokens ?? 0,
    };
  }
}

export function crearProveedorIA(configuracion: Configuracion): ProveedorIA {
  const { proveedor, modelo, claveApi, urlApi } = configuracion.ia;
  if (proveedor === 'anthropic' && claveApi)
    return new ProveedorAnthropic(modelo, claveApi, urlApi);
  return proveedor === 'simulado' ? new ProveedorSimulado() : new ProveedorNinguno();
}
