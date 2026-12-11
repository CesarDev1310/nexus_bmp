/** Lo que la API del asistente devuelve (HU-044, HU-045, HU-072). */
export interface EstadoAsistente {
  habilitado: boolean;
  disponible: boolean;
  proveedor: string;
  modelo: string;
  demostracion: boolean;
  consultasPorHora: number;
  consultasRestantes: number;
}

export interface FuenteCitada {
  n: number;
  tipo: string;
  id: string;
  titulo: string;
  enlace: string;
}

export interface RespuestaAsistente {
  id: string;
  respuesta: string;
  resultado: 'respondida' | 'sin_informacion';
  fuentes: FuenteCitada[];
}

export const NOMBRE_FUENTE: Record<string, string> = {
  solicitud: 'Solicitud',
  documento: 'Documento',
  orden: 'Orden de compra',
  gasto: 'Gasto',
  tarea: 'Tarea',
  producto: 'Producto',
  reporte: 'Reporte',
};

/** Un enlace de la API (`/documentos?id=1`) separado en ruta y parámetros para el enrutador. */
export function enlaceDe(enlace: string): { ruta: string; params: Record<string, string> } {
  const [ruta, consulta = ''] = enlace.split('?');
  return { ruta, params: Object.fromEntries(new URLSearchParams(consulta)) };
}
