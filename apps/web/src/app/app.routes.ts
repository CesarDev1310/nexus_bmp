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
    path: 'notificaciones',
    canActivate: [deEmpresa()],
    loadComponent: () => import('./paginas/notificaciones').then((m) => m.Notificaciones),
    title: titulo('Notificaciones'),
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
        path: 'empresa',
        loadComponent: () =>
          import('./paginas/configuracion/empresa').then((m) => m.ConfiguracionEmpresa),
        title: titulo('Empresa'),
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
