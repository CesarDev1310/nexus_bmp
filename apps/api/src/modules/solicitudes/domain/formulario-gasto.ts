/** HU-031: el formulario fijo del tipo de gasto que trae la plataforma. */
import type { Formulario } from './solicitud';

export const NOMBRE_GASTO = 'Gasto administrativo';

export const FORMULARIO_GASTO: Formulario = {
  campos: [
    { id: 'fecha', etiqueta: 'Fecha del gasto', tipo: 'fecha', obligatorio: true },
    { id: 'categoria', etiqueta: 'Categoría', tipo: 'categoria_gasto', obligatorio: true },
    { id: 'area', etiqueta: 'Área', tipo: 'area', obligatorio: true },
    { id: 'centro_costo', etiqueta: 'Centro de costo', tipo: 'centro_costo', obligatorio: true },
    { id: 'proveedor', etiqueta: 'Proveedor', tipo: 'texto', obligatorio: true },
    { id: 'comprobante', etiqueta: 'Número de comprobante', tipo: 'texto', obligatorio: true },
    { id: 'importe', etiqueta: 'Importe', tipo: 'importe', obligatorio: true, principal: true },
    { id: 'descripcion', etiqueta: 'Descripción', tipo: 'texto_largo', obligatorio: true },
  ],
  adjuntos: [{ id: 'sustento', nombre: 'Comprobante', obligatorio: true }],
};
