/** Permisos efectivos y matriz inicial de la sección 3 (D-12). */
import { type Modulo, MODULOS } from '../../empresas';

export const OPERACIONES = [
  'consultar',
  'crear',
  'editar',
  'aprobar',
  'eliminar',
  'exportar',
] as const;
export type Operacion = (typeof OPERACIONES)[number];

/** De menor a mayor amplitud. */
export const ALCANCES = ['propios', 'area', 'empresa'] as const;
export type Alcance = (typeof ALCANCES)[number];

export const ESPECIALES = [
  'documentos.sensibles',
  'solicitudes.modificar_cerradas',
  'gastos.anular',
] as const;
export type Especial = (typeof ESPECIALES)[number];

export interface Permiso {
  modulo: Modulo;
  operacion: Operacion;
  alcance: Alcance;
}

export type ClaveRol =
  | 'administrador'
  | 'gerente'
  | 'jefe_area'
  | 'analista'
  | 'colaborador'
  | 'compras'
  | 'almacen'
  | 'financiero'
  | 'auditor';

export interface Concesiones {
  permisos: Permiso[];
  especiales: Especial[];
}

export interface RolBase extends Concesiones {
  id: string;
  clave: ClaveRol | null;
  nombre: string;
}

export interface Efectivos {
  /** Clave `modulo.operacion` y el alcance más amplio entre los roles. */
  permisos: Map<string, Alcance>;
  especiales: Set<Especial>;
  /** Solo tiene el rol Auditor: queda en solo lectura. */
  auditorPuro: boolean;
}

export const clavePermiso = (modulo: Modulo, operacion: Operacion): string =>
  `${modulo}.${operacion}`;

const amplitud = (alcance: Alcance | undefined): number =>
  alcance === undefined ? -1 : ALCANCES.indexOf(alcance);

export function esAuditorPuro(claves: (ClaveRol | null)[]): boolean {
  return claves.length > 0 && claves.every((clave) => clave === 'auditor');
}

/** Unión por módulo y operación; prevalece el alcance más amplio. No hay permisos negativos. */
export function combinar(roles: (Concesiones & { clave: ClaveRol | null })[]): Efectivos {
  const permisos = new Map<string, Alcance>();
  const especiales = new Set<Especial>();
  for (const rol of roles) {
    for (const p of rol.permisos) {
      const clave = clavePermiso(p.modulo, p.operacion);
      if (amplitud(p.alcance) > amplitud(permisos.get(clave))) permisos.set(clave, p.alcance);
    }
    for (const especial of rol.especiales) especiales.add(especial);
  }
  return { permisos, especiales, auditorPuro: esAuditorPuro(roles.map((r) => r.clave)) };
}

/**
 * HU-009 CA5: indica si pasar de `antes` a `despues` daría al actor algo que hoy no tiene.
 */
export function amplia(actor: Efectivos, antes: Concesiones, despues: Concesiones): boolean {
  const previos = combinar([{ ...antes, clave: null }]);
  const nuevoPermiso = despues.permisos.some((p) => {
    const clave = clavePermiso(p.modulo, p.operacion);
    const pedido = amplitud(p.alcance);
    return (
      pedido > amplitud(previos.permisos.get(clave)) && pedido > amplitud(actor.permisos.get(clave))
    );
  });
  const nuevoEspecial = despues.especiales.some(
    (e) => !previos.especiales.has(e) && !actor.especiales.has(e),
  );
  return nuevoPermiso || nuevoEspecial;
}

/** HU-009 CA7: el Auditor solo consulta y exporta. */
export function permitidoParaAuditor(concesiones: Concesiones): boolean {
  return (
    concesiones.permisos.every((p) => p.operacion === 'consultar' || p.operacion === 'exportar') &&
    concesiones.especiales.every((e) => e === 'documentos.sensibles')
  );
}

/** Sin estas operaciones nadie podría volver a administrar la empresa. */
export function conservaAdministracion(concesiones: Concesiones): boolean {
  return (['consultar', 'crear', 'editar'] as const).every((operacion) =>
    concesiones.permisos.some(
      (p) => p.modulo === 'configuracion' && p.operacion === operacion && p.alcance === 'empresa',
    ),
  );
}

// Matriz de la sección 3, en el orden de MODULOS. C consultar, R registrar, E editar,
// A aprobar, D desactivar o eliminar; P propios, Ar área, Em empresa.
const LETRAS: Record<string, Operacion> = {
  C: 'consultar',
  R: 'crear',
  E: 'editar',
  A: 'aprobar',
  D: 'eliminar',
};
const ALCANCE_CORTO: Record<string, Alcance> = { P: 'propios', Ar: 'area', Em: 'empresa' };

function fila(celdas: string, exporta = true): Permiso[] {
  return celdas.split('|').flatMap((celda, i) => {
    if (celda === '-') return [];
    const [letras, corto] = celda.split(' ');
    const operaciones = [...letras].map((letra) => LETRAS[letra]);
    if (exporta && operaciones.includes('consultar')) operaciones.push('exportar');
    return operaciones.map((operacion) => ({
      modulo: MODULOS[i],
      operacion,
      alcance: ALCANCE_CORTO[corto],
    }));
  });
}

export interface RolPredefinido extends Concesiones {
  clave: ClaveRol;
  nombre: string;
}

export const ROLES_PREDEFINIDOS: readonly RolPredefinido[] = [
  {
    clave: 'administrador',
    nombre: 'Administrador empresarial',
    permisos: fila('CRED Em|CRED Em|C Em|C Em|C Em|CRED Em|CRED Em|C Em|C Em'),
    especiales: ['documentos.sensibles', 'solicitudes.modificar_cerradas'],
  },
  {
    clave: 'gerente',
    nombre: 'Gerente general',
    permisos: fila('-|CRA Em|CA Em|C Em|CA Em|C Em|CRE Em|C Em|-'),
    especiales: [],
  },
  {
    clave: 'jefe_area',
    nombre: 'Jefe de área',
    permisos: fila('-|CREA Ar|CRA Ar|C Ar|CA Ar|CR Ar|CRED Ar|C Ar|-'),
    especiales: [],
  },
  {
    clave: 'analista',
    nombre: 'Analista administrativo',
    permisos: fila('-|CRE Em|CR Em|C Em|CRE Em|CRE Em|CRE Em|C Em|-'),
    especiales: [],
  },
  {
    clave: 'colaborador',
    nombre: 'Colaborador',
    permisos: fila('-|CRE P|CRE P|-|CRE P|CRED P|CE P|-|-', false),
    especiales: [],
  },
  {
    clave: 'compras',
    nombre: 'Responsable de compras',
    permisos: fila('-|C Em|CRED Em|C Em|-|CR Em|CRE P|C Em|-'),
    especiales: [],
  },
  {
    clave: 'almacen',
    nombre: 'Responsable de almacén',
    permisos: fila('-|CR P|C Em|CRED Em|-|CR P|CRE P|C Em|-'),
    especiales: [],
  },
  {
    clave: 'financiero',
    nombre: 'Responsable financiero',
    permisos: fila('-|CA Em|C Em|-|CREDA Em|CR Em|CRE P|C Em|-'),
    especiales: ['gastos.anular'],
  },
  {
    clave: 'auditor',
    nombre: 'Auditor',
    permisos: fila('-|C Em|C Em|C Em|C Em|C Em|C Em|C Em|C Em'),
    especiales: [],
  },
];

/** Los que sostienen reglas del sistema y no pueden eliminarse. */
export const ROLES_FIJOS: readonly ClaveRol[] = ['administrador', 'colaborador', 'auditor'];
