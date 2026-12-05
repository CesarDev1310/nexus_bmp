/** Lo que lleva la orden impresa (HU-025 CA5). */
export interface OrdenImpresa {
  empresa: { razonSocial: string; identificador: string; direccion: string; correo: string };
  codigo: string;
  estado: string;
  /** `AAAA-MM-DD` en la zona horaria de la empresa. */
  fecha: string;
  solicitud: string;
  proveedor: {
    razonSocial: string;
    identificador: string;
    contacto: string;
    condicionesPago: string;
  };
  lineas: {
    numero: number;
    descripcion: string;
    unidad: string;
    cantidad: string;
    precio: string;
    tasa: string;
    total: string;
  }[];
  moneda: string;
  total: string;
  observaciones: string;
}

export abstract class GeneradorPdf {
  abstract orden(datos: OrdenImpresa): Promise<Buffer>;
}
