import { Routes } from '@angular/router';
import { DefinirPassword } from './paginas/acceso/definir-password';
import { InicioSesion } from './paginas/acceso/inicio-sesion';
import { Recuperar } from './paginas/acceso/recuperar';
import { SegundoFactor } from './paginas/acceso/segundo-factor';
import { Aviso } from './paginas/aviso';
import { Inicio } from './paginas/inicio';
import { Marco } from './paginas/marco';
import { conSesion, deEmpresa, sinSesion, soloPlataforma } from './sesion/sesion.guard';

const titulo = (texto: string) => `${texto} · NEXUS`;

const empresa: Routes = [
  { path: '', component: Inicio, canActivate: [deEmpresa()], title: titulo('Inicio') },
  {
    path: 'solicitudes',
    canActivate: [deEmpresa()],
    loadComponent: () => import('./paginas/solicitudes/lista').then((m) => m.ListaSolicitudes),
    title: titulo('Solicitudes'),
  },
  {
    path: 'solicitudes/nueva',
    canActivate: [deEmpresa('solicitudes', 'crear')],
    loadComponent: () => import('./paginas/solicitudes/nueva').then((m) => m.NuevaSolicitud),
    title: titulo('Nueva solicitud'),
  },
  {
    // Sin exigir permiso de rol: quien aprueba entra aunque no tenga otro (HU-020 CA1).
    path: 'solicitudes/:id',
    canActivate: [deEmpresa()],
    loadComponent: () => import('./paginas/solicitudes/detalle').then((m) => m.DetalleDeSolicitud),
    title: titulo('Solicitud'),
  },
  {
    path: 'inventario',
    canActivate: [deEmpresa('inventario')],
    loadComponent: () => import('./paginas/inventario/existencias').then((m) => m.Existencias),
    title: titulo('Inventario'),
  },
  {
    path: 'inventario/productos',
    canActivate: [deEmpresa('inventario')],
    loadComponent: () => import('./paginas/inventario/productos').then((m) => m.Productos),
    title: titulo('Productos'),
  },
  {
    path: 'inventario/productos/:id',
    canActivate: [deEmpresa('inventario')],
    loadComponent: () => import('./paginas/inventario/producto').then((m) => m.DetalleDeProducto),
    title: titulo('Producto'),
  },
  {
    path: 'inventario/almacenes',
    canActivate: [deEmpresa('inventario')],
    loadComponent: () => import('./paginas/inventario/almacenes').then((m) => m.Almacenes),
    title: titulo('Almacenes'),
  },
  {
    path: 'activos',
    canActivate: [deEmpresa('inventario')],
    loadComponent: () => import('./paginas/inventario/activos').then((m) => m.Activos),
    title: titulo('Activos'),
  },
  {
    path: 'activos/:id',
    canActivate: [deEmpresa('inventario')],
    loadComponent: () => import('./paginas/inventario/activo').then((m) => m.DetalleDeActivo),
    title: titulo('Activo'),
  },
  {
    path: 'mi-plan',
    canActivate: [deEmpresa('configuracion')],
    loadComponent: () => import('./paginas/mi-plan').then((m) => m.PaginaMiPlan),
    title: titulo('Mi plan'),
  },
  {
    path: 'notificaciones',
    canActivate: [deEmpresa()],
    loadComponent: () => import('./paginas/notificaciones').then((m) => m.Notificaciones),
    title: titulo('Notificaciones'),
  },
  {
    path: 'indicadores',
    canActivate: [deEmpresa('reportes')],
    loadComponent: () => import('./paginas/indicadores').then((m) => m.PaginaIndicadores),
    title: titulo('Indicadores'),
  },
  {
    path: 'ordenes-compra',
    canActivate: [deEmpresa('compras')],
    loadComponent: () => import('./paginas/compras/ordenes').then((m) => m.Ordenes),
    title: titulo('Órdenes de compra'),
  },
  {
    path: 'ordenes-compra/nueva',
    canActivate: [deEmpresa('compras', 'crear')],
    loadComponent: () => import('./paginas/compras/orden').then((m) => m.OrdenDeCompra),
    title: titulo('Nueva orden de compra'),
  },
  {
    path: 'ordenes-compra/cotizaciones',
    canActivate: [deEmpresa('compras')],
    loadComponent: () => import('./paginas/compras/cotizaciones').then((m) => m.Cotizaciones),
    title: titulo('Cotizaciones'),
  },
  {
    path: 'ordenes-compra/:id',
    canActivate: [deEmpresa('compras')],
    loadComponent: () => import('./paginas/compras/orden').then((m) => m.OrdenDeCompra),
    title: titulo('Orden de compra'),
  },
  {
    path: 'proveedores',
    canActivate: [deEmpresa('compras')],
    loadComponent: () => import('./paginas/compras/proveedores').then((m) => m.Proveedores),
    title: titulo('Proveedores'),
  },
  {
    // La gestiona el Administrador o quien lleva los gastos: cada acción revisa el permiso.
    path: 'centros-costo',
    canActivate: [deEmpresa()],
    loadComponent: () => import('./paginas/compras/centros').then((m) => m.CentrosDeCosto),
    title: titulo('Centros de costo'),
  },
  {
    path: 'gastos',
    canActivate: [deEmpresa('gastos')],
    loadComponent: () => import('./paginas/gastos/lista').then((m) => m.Gastos),
    title: titulo('Gastos'),
  },
  {
    path: 'presupuestos',
    canActivate: [deEmpresa('gastos')],
    loadComponent: () => import('./paginas/gastos/presupuestos').then((m) => m.PaginaPresupuestos),
    title: titulo('Presupuestos'),
  },
  {
    // Como los centros de costo: la gestiona el Administrador o quien lleva los gastos.
    path: 'categorias-gasto',
    canActivate: [deEmpresa()],
    loadComponent: () => import('./paginas/gastos/categorias').then((m) => m.CategoriasDeGasto),
    title: titulo('Categorías de gasto'),
  },
  {
    path: 'tareas',
    canActivate: [deEmpresa('tareas')],
    loadComponent: () => import('./paginas/tareas/lista').then((m) => m.Tareas),
    title: titulo('Tareas'),
  },
  {
    path: 'tareas/:id',
    canActivate: [deEmpresa('tareas')],
    loadComponent: () => import('./paginas/tareas/detalle').then((m) => m.DetalleDeTarea),
    title: titulo('Tarea'),
  },
  {
    path: 'reportes/compras',
    canActivate: [deEmpresa('compras')],
    loadComponent: () => import('./paginas/reportes/compras').then((m) => m.ReporteCompras),
    title: titulo('Reporte de compras'),
  },
  {
    path: 'reportes/inventario',
    canActivate: [deEmpresa('inventario')],
    loadComponent: () => import('./paginas/reportes/inventario').then((m) => m.ReporteInventario),
    title: titulo('Reporte de inventario'),
  },
  {
    path: 'reportes/tendencias',
    canActivate: [deEmpresa('reportes')],
    loadComponent: () => import('./paginas/reportes/tendencias').then((m) => m.PaginaTendencias),
    title: titulo('Tendencias'),
  },
  {
    path: 'reportes/gastos-y-compras',
    canActivate: [deEmpresa('reportes')],
    loadComponent: () =>
      import('./paginas/reportes/gerenciales').then((m) => m.IndicadoresGerenciales),
    title: titulo('Gastos y compras'),
  },
  {
    path: 'documentos',
    canActivate: [deEmpresa('documentos')],
    loadComponent: () => import('./paginas/documentos/documentos').then((m) => m.Documentos),
    title: titulo('Documentos'),
  },
  {
    path: 'auditoria',
    canActivate: [deEmpresa('auditoria')],
    loadComponent: () => import('./paginas/auditoria').then((m) => m.Auditoria),
    title: titulo('Auditoría'),
  },
  {
    path: 'auditoria/ia',
    canActivate: [deEmpresa('auditoria')],
    loadComponent: () => import('./paginas/asistente/registro').then((m) => m.RegistroIA),
    title: titulo('Consultas al asistente'),
  },
  {
    path: 'asistente',
    canActivate: [deEmpresa()],
    loadComponent: () => import('./paginas/asistente/asistente').then((m) => m.Asistente),
    title: titulo('Asistente'),
  },
  {
    path: 'reportes/anomalias',
    canActivate: [deEmpresa('reportes')],
    loadComponent: () => import('./paginas/asistente/anomalias').then((m) => m.Anomalias),
    title: titulo('Anomalías'),
  },
  {
    path: 'configuracion',
    canActivate: [deEmpresa('configuracion')],
    children: [
      {
        path: '',
        loadComponent: () => import('./paginas/configuracion/indice').then((m) => m.Configuracion),
        title: titulo('Configuración'),
      },
      {
        path: 'asistente',
        canActivate: [deEmpresa('configuracion', 'editar')],
        loadComponent: () =>
          import('./paginas/asistente/configuracion-asistente').then(
            (m) => m.ConfiguracionAsistente,
          ),
        title: titulo('Asistente de IA'),
      },
      {
        path: 'automatizaciones',
        canActivate: [deEmpresa('configuracion', 'editar')],
        loadComponent: () =>
          import('./paginas/configuracion/automatizaciones').then((m) => m.Automatizaciones),
        title: titulo('Automatizaciones'),
      },
      {
        path: 'recordatorios',
        canActivate: [deEmpresa('configuracion', 'editar')],
        loadComponent: () =>
          import('./paginas/configuracion/recordatorios').then((m) => m.Recordatorios),
        title: titulo('Recordatorios y envíos'),
      },
      {
        path: 'integraciones',
        canActivate: [deEmpresa('configuracion', 'editar')],
        loadComponent: () =>
          import('./paginas/configuracion/integraciones').then((m) => m.Integraciones),
        title: titulo('Integraciones'),
      },
      {
        path: 'empresa',
        loadComponent: () =>
          import('./paginas/configuracion/empresa').then((m) => m.ConfiguracionEmpresa),
        title: titulo('Empresa'),
      },
      {
        path: 'calendario',
        loadComponent: () => import('./paginas/configuracion/calendario').then((m) => m.Calendario),
        title: titulo('Calendario laboral'),
      },
      {
        path: 'areas',
        loadComponent: () => import('./paginas/configuracion/areas').then((m) => m.Areas),
        title: titulo('Áreas'),
      },
      {
        path: 'cargos',
        loadComponent: () => import('./paginas/configuracion/cargos').then((m) => m.Cargos),
        title: titulo('Cargos'),
      },
      {
        path: 'usuarios',
        loadComponent: () => import('./paginas/configuracion/usuarios').then((m) => m.Usuarios),
        title: titulo('Usuarios'),
      },
      {
        path: 'usuarios/:id',
        loadComponent: () =>
          import('./paginas/configuracion/usuario').then((m) => m.UsuarioDetalle),
        title: titulo('Usuario'),
      },
      {
        path: 'roles',
        loadComponent: () => import('./paginas/configuracion/roles').then((m) => m.Roles),
        title: titulo('Roles'),
      },
      {
        path: 'tipos-solicitud',
        loadComponent: () => import('./paginas/configuracion/tipos').then((m) => m.Tipos),
        title: titulo('Tipos de solicitud'),
      },
      {
        path: 'tipos-solicitud/nuevo',
        loadComponent: () => import('./paginas/configuracion/tipo').then((m) => m.Tipo),
        title: titulo('Nuevo tipo'),
      },
      {
        path: 'tipos-solicitud/:id',
        loadComponent: () => import('./paginas/configuracion/tipo').then((m) => m.Tipo),
        title: titulo('Tipo de solicitud'),
      },
    ],
  },
];

const plataforma: Routes = [
  {
    path: 'plataforma',
    canActivate: [soloPlataforma],
    children: [
      {
        path: 'empresas',
        loadComponent: () => import('./paginas/plataforma/empresas').then((m) => m.Empresas),
        title: titulo('Empresas'),
      },
      {
        path: 'empresas/:id',
        loadComponent: () =>
          import('./paginas/plataforma/empresa').then((m) => m.EmpresaPlataforma),
        title: titulo('Empresa'),
      },
      {
        path: 'planes',
        loadComponent: () => import('./paginas/plataforma/planes').then((m) => m.Planes),
        title: titulo('Planes'),
      },
      {
        path: 'consumo',
        loadComponent: () => import('./paginas/plataforma/consumo').then((m) => m.Consumo),
        title: titulo('Consumo'),
      },
      {
        path: 'avisos',
        loadComponent: () => import('./paginas/plataforma/avisos').then((m) => m.AvisosPlataforma),
        title: titulo('Avisos'),
      },
      {
        path: 'retencion',
        loadComponent: () => import('./paginas/plataforma/retencion').then((m) => m.Retencion),
        title: titulo('Retención'),
      },
      {
        path: 'superadministradores',
        loadComponent: () => import('./paginas/plataforma/superadmins').then((m) => m.Superadmins),
        title: titulo('Superadministradores'),
      },
    ],
  },
];

export const routes: Routes = [
  {
    path: 'ingresar',
    component: InicioSesion,
    canActivate: [sinSesion],
    title: titulo('Ingresar'),
  },
  { path: 'recuperar', component: Recuperar, title: titulo('Recuperar contraseña') },
  { path: 'restablecer', component: DefinirPassword, title: titulo('Nueva contraseña') },
  {
    path: 'activar',
    component: DefinirPassword,
    data: { activacion: true },
    title: titulo('Activar cuenta'),
  },
  {
    path: 'mfa',
    component: SegundoFactor,
    canActivate: [conSesion],
    title: titulo('Segundo factor'),
  },
  {
    path: 'sin-conexion',
    component: Aviso,
    data: { titulo: 'Sin conexión', texto: 'No se pudo cargar. Intente nuevamente.' },
    title: titulo('Sin conexión'),
  },
  {
    path: '',
    component: Marco,
    canActivate: [conSesion],
    children: [
      ...empresa,
      ...plataforma,
      {
        path: 'cuenta',
        loadComponent: () => import('./paginas/cuenta').then((m) => m.Cuenta),
        title: titulo('Mi cuenta'),
      },
      {
        path: 'sin-acceso',
        component: Aviso,
        data: { titulo: 'Sin acceso', texto: 'No tiene permiso para ver esta pantalla.' },
        title: titulo('Sin acceso'),
      },
    ],
  },
  { path: '**', redirectTo: '' },
];
