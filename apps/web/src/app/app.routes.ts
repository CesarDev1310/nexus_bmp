import { Routes } from '@angular/router';
import { Inicio } from './paginas/inicio';
import { InicioSesion } from './paginas/inicio-sesion';
import { conSesion, sinSesion } from './sesion/sesion.guard';

export const routes: Routes = [
  {
    path: 'ingresar',
    component: InicioSesion,
    canActivate: [sinSesion],
    title: 'Ingresar · NEXUS',
  },
  { path: '', component: Inicio, canActivate: [conSesion], title: 'Inicio · NEXUS' },
  { path: '**', redirectTo: '' },
];
