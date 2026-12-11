/**
 * HU-071 CA1: la pasarela es un puerto. La tarjeta se captura en el entorno del proveedor; a
 * NEXUS solo llegan una referencia de cobro y una etiqueta para reconocerla (marca y terminación).
 */
export interface DatosSesion {
  pagoId: string;
  empresaId: string;
  monto: number;
  moneda: string;
  descripcion: string;
  guardarMetodo: boolean;
  /** Ruta de la web a la que el proveedor devuelve a la persona. */
  retorno: string;
}

export interface SesionDePago {
  sesionExterna: string;
  /** Dónde la persona escribe la tarjeta: una página del proveedor. */
  urlPago: string;
}

export interface MetodoDePago {
  referencia: string;
  etiqueta: string;
}

export interface EventoDePago {
  /** Identifica el evento: el proveedor puede enviarlo más de una vez. */
  id: string;
  tipo: 'pago.exitoso' | 'pago.fallido';
  sesionExterna: string;
  metodo: MetodoDePago | null;
  error: string | null;
}

export interface ResultadoDeCobro {
  resultado: 'pagado' | 'fallido';
  error: string | null;
}

export abstract class PasarelaPagos {
  abstract readonly id: string;
  /** Falso cuando no hay proveedor configurado. */
  abstract readonly disponible: boolean;
  /** Verdadero si es un simulador: la web lo avisa para que nadie lo tome por un cobro real. */
  abstract readonly demostracion: boolean;
  abstract crearSesion(datos: DatosSesion): Promise<SesionDePago>;
  /** Cobro sin la persona presente, con la referencia que el proveedor entregó. */
  abstract cobrar(datos: {
    pagoId: string;
    referencia: string;
    monto: number;
    moneda: string;
  }): Promise<ResultadoDeCobro>;
  /** CA2: nulo si la firma no es válida; nunca se confía en un evento sin verificar. */
  abstract leerEvento(cuerpo: Buffer, firma: string | undefined, ahora: Date): EventoDePago | null;
}
