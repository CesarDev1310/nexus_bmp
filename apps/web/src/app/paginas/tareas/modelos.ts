import type { Referencia } from '../solicitudes/modelos';

export const PRIORIDADES = ['Baja', 'Media', 'Alta'] as const;
export const ESTADOS_TAREA = ['Pendiente', 'En progreso', 'Completada', 'Cancelada'] as const;

export interface Tarea {
  id: string;
  titulo: string;
  descripcion: string;
  prioridad: string;
  fechaLimite: string;
  estado: string;
  responsable: Referencia | null;
  area: Referencia | null;
  creadaPor: Referencia;
  entidad: { tipo: 'solicitud' | 'orden'; id: string } | null;
  vencida: boolean;
  cumplimiento: string;
  version: number;
  acciones: {
    editar: boolean;
    tomar: boolean;
    iniciar: boolean;
    completar: boolean;
    cancelar: boolean;
    reabrir: boolean;
    comentar: boolean;
  };
}

export interface DetalleTarea extends Tarea {
  comentarios: { id: string; autor: Referencia; texto: string; fecha: string }[];
}

export interface OpcionesTarea {
  responsables: Referencia[];
  areas: Referencia[];
}

/** El formulario de alta y edición. `asignada` es `persona:<id>` o `area:<id>`. */
export const tareaNueva = () => ({
  titulo: '',
  descripcion: '',
  prioridad: 'Media',
  fechaLimite: '',
  asignada: '',
});
export type EdicionTarea = ReturnType<typeof tareaNueva>;

export function cuerpoDeTarea({ asignada, ...datos }: EdicionTarea) {
  const [clase, id] = asignada.split(':');
  return {
    ...datos,
    responsableId: clase === 'persona' ? id : null,
    areaId: clase === 'area' ? id : null,
  };
}
