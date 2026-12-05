/** HU-024: el formulario fijo del tipo de solicitud que trae la plataforma. */
import type { Formulario } from './solicitud';

export const NOMBRE_COMPRA = 'Solicitud de compra';

export const FORMULARIO_COMPRA: Formulario = {
  campos: [
    { id: 'centro_costo', etiqueta: 'Centro de costo', tipo: 'centro_costo', obligatorio: true },
    { id: 'justificacion', etiqueta: 'Justificación', tipo: 'texto_largo', obligatorio: true },
    { id: 'lineas', etiqueta: 'Líneas', tipo: 'lineas', obligatorio: true },
    // Lo calcula el servidor; de la persona solo toma moneda y tipo de cambio.
    { id: 'total', etiqueta: 'Total', tipo: 'importe', obligatorio: true, principal: true },
  ],
  adjuntos: [
    { id: 'cotizacion', nombre: 'Cotización referencial', obligatorio: false },
    { id: 'especificacion', nombre: 'Especificaciones', obligatorio: false },
  ],
};
