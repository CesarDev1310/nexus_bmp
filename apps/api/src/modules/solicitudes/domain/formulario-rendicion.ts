/** HU-032: el formulario fijo de la rendición de gastos que trae la plataforma. */
import type { Formulario } from './solicitud';

export const NOMBRE_RENDICION = 'Rendición de gastos';

export const FORMULARIO_RENDICION: Formulario = {
  campos: [
    { id: 'descripcion', etiqueta: 'Motivo', tipo: 'texto_largo', obligatorio: true },
    // De la persona solo toma cuáles son: el detalle y el total los pone el servidor.
    { id: 'gastos', etiqueta: 'Gastos', tipo: 'gastos', obligatorio: true },
    { id: 'total', etiqueta: 'Total', tipo: 'importe', obligatorio: true, principal: true },
  ],
  // Cada gasto lleva su propio comprobante.
  adjuntos: [],
};
