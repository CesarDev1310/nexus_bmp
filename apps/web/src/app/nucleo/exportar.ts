import { type Api, guardarArchivo } from './api';

const ESPERA_MS = 2000;

export interface Exportacion {
  /** Ruta que genera el archivo. */
  ruta: string;
  cuerpo: object;
  nombre: string;
  /** Avisa que el archivo se está generando aparte. */
  generando: (enCurso: boolean) => void;
  cancelada: () => boolean;
}

/** Descarga la exportación, esperándola si el volumen obliga a generarla aparte (sección 2.2). */
export async function descargarExportacion(api: Api, pedido: Exportacion): Promise<void> {
  const respuesta = await api.archivo(pedido.ruta, pedido.cuerpo);
  if (respuesta.estado !== 202) {
    guardarArchivo(respuesta.contenido, pedido.nombre);
    return;
  }
  const { exportacionId } = JSON.parse(await respuesta.contenido.text()) as {
    exportacionId: string;
  };
  pedido.generando(true);
  try {
    const base = `/exportaciones/${exportacionId}`;
    let estado = 'Pendiente';
    while (estado === 'Pendiente' && !pedido.cancelada()) {
      await new Promise((resolver) => setTimeout(resolver, ESPERA_MS));
      ({ estado } = await api.get<{ estado: string }>(base));
    }
    if (estado === 'Lista') {
      guardarArchivo((await api.archivo(`${base}/archivo`)).contenido, pedido.nombre);
    } else if (!pedido.cancelada()) {
      throw new Error('La exportación falló.');
    }
  } finally {
    pedido.generando(false);
  }
}
