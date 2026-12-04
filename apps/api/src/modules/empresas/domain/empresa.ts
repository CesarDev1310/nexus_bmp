export type EstadoEmpresa = 'Activa' | 'Suspendida' | 'Desactivada';

export interface ResumenEmpresa {
  id: string;
  nombreComercial: string;
  estado: EstadoEmpresa;
}
