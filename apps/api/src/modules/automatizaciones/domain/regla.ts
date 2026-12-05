/** HU-038 y HU-039: qué dispara una regla, qué compara y qué puede hacer. */
import { esUuid } from '../../../shared/clave-tenant';
import { ErrorValidacion } from '../../../shared/errores';

export const ENTIDADES_REGLA = ['solicitud', 'tarea'] as const;
export type EntidadRegla = (typeof ENTIDADES_REGLA)[number];

export const EVENTOS_REGLA = ['creacion', 'actualizacion', 'cambio_estado'] as const;
export type EventoRegla = (typeof EVENTOS_REGLA)[number];

export const OPERADORES = ['igual', 'distinto', 'mayor_igual', 'menor_igual'] as const;
export type Operador = (typeof OPERADORES)[number];

export const CAMPOS_REGLA: Record<EntidadRegla, readonly string[]> = {
  solicitud: ['tipoId', 'estado', 'areaId', 'importe'],
  tarea: ['estado', 'prioridad', 'areaId', 'responsableId'],
};

/** CA2: ninguna aprueba, rechaza ni mueve dinero. */
export const TIPOS_ACCION = ['notificar', 'crear_tarea', 'asignar_tarea', 'iniciar_flujo'] as const;
export type TipoAccion = (typeof TIPOS_ACCION)[number];

const PRIORIDADES = ['Baja', 'Media', 'Alta'] as const;
export const MAXIMO_CONDICIONES = 5;
/** CA4: las cadenas se cortan al tercer nivel. */
export const NIVEL_MAXIMO = 3;
/** HU-039 CA3: tres reintentos con espera creciente. */
export const ESPERAS_SEG = [60, 300, 1800] as const;

export const ESTADOS_EJECUCION = ['Pendiente', 'Exitosa', 'Fallida', 'Omitida'] as const;
export type EstadoEjecucion = (typeof ESTADOS_EJECUCION)[number];

export interface Condicion {
  campo: string;
  operador: Operador;
  valor: string;
}

export type AccionRegla =
  | { tipo: 'notificar'; mensaje: string; usuarioId: string | null; rolId: string | null }
  | {
      tipo: 'crear_tarea';
      titulo: string;
      descripcion: string;
      prioridad: (typeof PRIORIDADES)[number];
      diasPlazo: number;
      responsableId: string | null;
      areaId: string | null;
    }
  | { tipo: 'asignar_tarea'; responsableId: string }
  | { tipo: 'iniciar_flujo'; tipoId: string; asunto: string };

type Crudo = Record<string, unknown>;

const objeto = (valor: unknown): Crudo =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor) ? (valor as Crudo) : {};

function texto(valor: unknown, campo: string, maximo = 150): string {
  const limpio = typeof valor === 'string' ? valor.trim() : '';
  if (!limpio) throw new ErrorValidacion('Este campo es obligatorio.', campo);
  if (limpio.length > maximo) {
    throw new ErrorValidacion(`Use como máximo ${maximo} caracteres.`, campo);
  }
  return limpio;
}

function referencia(valor: unknown, campo: string): string | null {
  if (valor === undefined || valor === null || valor === '') return null;
  if (typeof valor !== 'string' || !esUuid(valor)) {
    throw new ErrorValidacion('Seleccione una opción de la lista.', campo);
  }
  return valor;
}

function obligatoria(valor: unknown, campo: string): string {
  const id = referencia(valor, campo);
  if (!id) throw new ErrorValidacion('Este campo es obligatorio.', campo);
  return id;
}

export function leerCondiciones(entidad: EntidadRegla, crudas: unknown[]): Condicion[] {
  return crudas.map((cruda) => {
    const { campo, operador, valor } = objeto(cruda);
    if (typeof campo !== 'string' || !CAMPOS_REGLA[entidad].includes(campo)) {
      throw new ErrorValidacion('Ese dato no se puede comparar.', 'condiciones');
    }
    if (!(OPERADORES as readonly unknown[]).includes(operador)) {
      throw new ErrorValidacion('Comparación desconocida.', 'condiciones');
    }
    const numerica = operador === 'mayor_igual' || operador === 'menor_igual';
    const limpio = texto(valor, 'condiciones');
    if (numerica && (campo !== 'importe' || !/^\d{1,16}(\.\d{1,2})?$/.test(limpio))) {
      throw new ErrorValidacion('Mayor y menor solo comparan importes.', 'condiciones');
    }
    return { campo, operador: operador as Operador, valor: limpio };
  });
}

export function leerAccion(entidad: EntidadRegla, cruda: unknown): AccionRegla {
  const a = objeto(cruda);
  switch (a.tipo) {
    case 'notificar': {
      const usuarioId = referencia(a.usuarioId, 'usuarioId');
      const rolId = referencia(a.rolId, 'rolId');
      if (!usuarioId === !rolId) {
        throw new ErrorValidacion('Avise a una persona o a un rol.', 'usuarioId');
      }
      return { tipo: 'notificar', mensaje: texto(a.mensaje, 'mensaje'), usuarioId, rolId };
    }
    case 'crear_tarea': {
      const responsableId = referencia(a.responsableId, 'responsableId');
      const areaId = referencia(a.areaId, 'areaId');
      if (!responsableId === !areaId) {
        throw new ErrorValidacion('Asigne la tarea a una persona o a un área.', 'responsableId');
      }
      const diasPlazo = Number(a.diasPlazo);
      if (!Number.isInteger(diasPlazo) || diasPlazo < 0 || diasPlazo > 365) {
        throw new ErrorValidacion('Ingrese un plazo entre 0 y 365 días.', 'diasPlazo');
      }
      const prioridad = PRIORIDADES.find((p) => p === a.prioridad);
      if (!prioridad) throw new ErrorValidacion('Seleccione la prioridad.', 'prioridad');
      return {
        tipo: 'crear_tarea',
        titulo: texto(a.titulo, 'titulo'),
        descripcion: typeof a.descripcion === 'string' ? a.descripcion.trim().slice(0, 2000) : '',
        prioridad,
        diasPlazo,
        responsableId,
        areaId,
      };
    }
    case 'asignar_tarea':
      if (entidad !== 'tarea') {
        throw new ErrorValidacion('Solo las reglas de tareas pueden asignarlas.', 'tipo');
      }
      return {
        tipo: 'asignar_tarea',
        responsableId: obligatoria(a.responsableId, 'responsableId'),
      };
    case 'iniciar_flujo':
      return {
        tipo: 'iniciar_flujo',
        tipoId: obligatoria(a.tipoId, 'tipoId'),
        asunto: texto(a.asunto, 'asunto'),
      };
    default:
      throw new ErrorValidacion('Acción desconocida.', 'tipo');
  }
}

/** Deben cumplirse todas. Sin condiciones, siempre. */
export function cumple(condiciones: Condicion[], datos: Record<string, string | null>): boolean {
  return condiciones.every(({ campo, operador, valor }) => {
    const dato = datos[campo] ?? null;
    if (operador === 'igual') return dato === valor;
    if (operador === 'distinto') return dato !== valor;
    if (dato === null) return false;
    return operador === 'mayor_igual'
      ? Number(dato) >= Number(valor)
      : Number(dato) <= Number(valor);
  });
}

/** Segundos hasta el siguiente intento, o null si ya no quedan. */
export const espera = (intentosHechos: number): number | null =>
  ESPERAS_SEG[intentosHechos - 1] ?? null;
