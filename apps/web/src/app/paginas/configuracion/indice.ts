import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AccesoService } from '../../nucleo/acceso.service';

@Component({
  selector: 'app-configuracion',
  imports: [RouterLink],
  template: `
    <h1 class="titulo">Configuración</h1>
    <ul class="mt-4 grid gap-3 sm:grid-cols-2">
      @for (item of secciones; track item.ruta) {
        <li class="tarjeta">
          <a [routerLink]="item.ruta">{{ item.texto }}</a>
          <p class="mt-1 text-sm text-slate-600">{{ item.detalle }}</p>
        </li>
      }
    </ul>
  `,
})
export class Configuracion {
  private readonly acceso = inject(AccesoService);

  protected readonly secciones = [
    { ruta: 'empresa', texto: 'Empresa', detalle: 'Datos, parámetros y logotipo.' },
    { ruta: 'usuarios', texto: 'Usuarios', detalle: 'Invitaciones, estados y roles.' },
    { ruta: 'roles', texto: 'Roles y permisos', detalle: 'Qué puede hacer cada rol.' },
    { ruta: 'areas', texto: 'Áreas', detalle: 'Organigrama y jefaturas.' },
    { ruta: 'cargos', texto: 'Cargos', detalle: 'Puestos y su dependencia.' },
    { ruta: 'calendario', texto: 'Calendario laboral', detalle: 'Días hábiles y feriados.' },
    { ruta: '/mi-plan', texto: 'Mi plan', detalle: 'Límites contratados y consumo.' },
    {
      ruta: '/centros-costo',
      texto: 'Centros de costo',
      detalle: 'Dónde se imputan compras y gastos.',
    },
    ...(this.acceso.puede('configuracion', 'editar')
      ? [
          {
            ruta: 'automatizaciones',
            texto: 'Automatizaciones',
            detalle: 'Reglas que actúan solas y sus ejecuciones.',
          },
          {
            ruta: 'recordatorios',
            texto: 'Recordatorios y envíos',
            detalle: 'Frecuencia de recordatorios y registro de correos.',
          },
          {
            ruta: 'asistente',
            texto: 'Asistente de IA',
            detalle: 'Habilitar consultas, resúmenes y anomalías.',
          },
          {
            ruta: 'integraciones',
            texto: 'Integraciones',
            detalle: 'Calendario y correo, API, webhooks y su registro.',
          },
        ]
      : []),
    ...(this.acceso.tiene('solicitudes')
      ? [
          {
            ruta: 'tipos-solicitud',
            texto: 'Tipos de solicitud',
            detalle: 'Formularios y flujos de aprobación.',
          },
        ]
      : []),
  ];
}
