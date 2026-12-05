// Datos ficticios de la fase 2 de QA (HU-001 CA8).
import type { ClaveRol } from '../src/modules/accesos/domain/permisos';
import type { Modulo } from '../src/modules/empresas/domain/empresa';

interface UsuarioSemilla {
  correo: string;
  nombres: string;
  apellidos: string;
  estado?: 'Activo' | 'Inactivo';
  /** Además del rol base, salvo `auditor`, que queda solo. */
  roles?: ClaveRol[];
  area?: string;
}

interface AreaSemilla {
  nombre: string;
  padre?: string;
  jefe?: string;
}

/** Tipo de solicitud con su formulario y un flujo activo. */
interface TipoSemilla {
  nombre: string;
  campos: object[];
  adjuntos: object[];
  etapas: object[];
}

interface EmpresaSemilla {
  id: string;
  razonSocial: string;
  ruc: string;
  estado: 'Activa' | 'Suspendida';
  usuarios: UsuarioSemilla[];
  areas?: AreaSemilla[];
  respaldo?: string;
  tipos?: TipoSemilla[];
  /** Además de los del MVP. */
  modulos?: Modulo[];
  centros?: { codigo: string; nombre: string; area: string }[];
  gastos?: { tipo: string; categorias: string[] }[];
}

const persona = (
  correo: string,
  nombres: string,
  apellidos: string,
  extra: Partial<UsuarioSemilla> = {},
): UsuarioSemilla => ({ correo, nombres, apellidos, ...extra });

export const SUPERADMINS = [
  persona('super1@nexus.test', 'Sofía', 'Plataforma'),
  persona('super2@nexus.test', 'Saúl', 'Plataforma'),
];

export const EMPRESAS: EmpresaSemilla[] = [
  {
    id: '0a000000-0000-4000-8000-000000000001',
    razonSocial: 'Comercial Andina SAC',
    ruc: '20123456789',
    estado: 'Activa',
    usuarios: [
      persona('admin.a@andina.test', 'Administrador', 'Andina', { roles: ['administrador'] }),
      persona('admin.a2@andina.test', 'Segundo Administrador', 'Andina', {
        roles: ['administrador'],
      }),
      persona('ana.perez@andina.test', 'Ana', 'Pérez', { area: 'Operaciones' }),
      persona('luis.rojas@andina.test', 'Luis', 'Rojas', {
        roles: ['jefe_area'],
        area: 'Operaciones',
      }),
      persona('maria.gomez@andina.test', 'María', 'Gómez', {
        roles: ['gerente'],
        area: 'Gerencia',
      }),
      persona('pedro.salas@andina.test', 'Pedro', 'Salas', {
        roles: ['jefe_area'],
        area: 'Finanzas',
      }),
      persona('rosa.quispe@andina.test', 'Rosa', 'Quispe', {
        roles: ['analista'],
        area: 'Finanzas',
      }),
      persona('carlos.diaz@andina.test', 'Carlos', 'Díaz', { roles: ['auditor'] }),
      persona('carla.vega@andina.test', 'Carla', 'Vega', { roles: ['compras'], area: 'Finanzas' }),
      persona('felix.ramos@andina.test', 'Félix', 'Ramos', {
        roles: ['financiero'],
        area: 'Finanzas',
      }),
      persona('hugo.torres@andina.test', 'Hugo', 'Torres', {
        roles: ['almacen'],
        area: 'Logística',
      }),
      persona('ex.usuario@andina.test', 'Ex', 'Usuario', { estado: 'Inactivo' }),
    ],
    areas: [
      { nombre: 'Gerencia', jefe: 'maria.gomez@andina.test' },
      { nombre: 'Operaciones', padre: 'Gerencia', jefe: 'luis.rojas@andina.test' },
      { nombre: 'Logística', padre: 'Operaciones' },
      { nombre: 'Finanzas', padre: 'Gerencia', jefe: 'pedro.salas@andina.test' },
    ],
    respaldo: 'pedro.salas@andina.test',
    modulos: ['compras', 'inventario', 'gastos', 'tareas'],
    gastos: [{ tipo: 'Operativos', categorias: ['Movilidad', 'Útiles de oficina'] }],
    centros: [{ codigo: 'CC-001', nombre: 'Operación', area: 'Operaciones' }],
    tipos: [
      {
        nombre: 'Compra de bienes',
        campos: [
          { id: 'monto', etiqueta: 'Importe', tipo: 'importe', obligatorio: true, principal: true },
          { id: 'detalle', etiqueta: 'Detalle', tipo: 'texto_largo', obligatorio: false },
        ],
        adjuntos: [{ id: 'cotizacion', nombre: 'Cotización', obligatorio: false }],
        etapas: [{ tipo: 'jefe_area', plazoHoras: 48 }],
      },
      {
        nombre: 'Capacitación',
        campos: [
          { id: 'curso', etiqueta: 'Curso', tipo: 'texto', obligatorio: true },
          {
            id: 'modalidad',
            etiqueta: 'Modalidad',
            tipo: 'lista',
            obligatorio: true,
            opciones: ['Presencial', 'Virtual'],
          },
          { id: 'inicio', etiqueta: 'Fecha de inicio', tipo: 'fecha', obligatorio: false },
        ],
        adjuntos: [],
        etapas: [{ tipo: 'jefe_area' }, { tipo: 'jefe_superior' }],
      },
    ],
  },
  {
    id: '0b000000-0000-4000-8000-000000000002',
    razonSocial: 'Servicios del Sur SAC',
    ruc: '20987654321',
    estado: 'Activa',
    usuarios: [persona('admin@sur.test', 'Administrador', 'Sur', { roles: ['administrador'] })],
  },
  {
    id: '0c000000-0000-4000-8000-000000000003',
    razonSocial: 'Empresa C Auxiliar SAC',
    ruc: '20555555555',
    estado: 'Suspendida',
    usuarios: [persona('user@empresac.test', 'Usuario', 'Empresa C')],
  },
];
