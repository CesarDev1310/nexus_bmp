import { Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { type Credencial, Credenciales } from './credenciales';
import { Oficina } from './oficina';
import { RegistroIntegraciones } from './registro-integraciones';
import { type Webhook, Webhooks } from './webhooks';

/** Todo lo que conecta NEXUS con otros sistemas (HU-048, 049, 069 y 081). */
@Component({
  selector: 'app-integraciones',
  imports: [RouterLink, Oficina, Credenciales, Webhooks, RegistroIntegraciones],
  template: `
    <p><a routerLink="/configuracion">Volver a configuración</a></p>
    <h1 class="titulo mt-2">Integraciones</h1>
    <app-oficina class="mt-4" />
    <app-credenciales class="mt-4" (cargadas)="credenciales.set($event)" />
    <app-webhooks class="mt-4" (cargados)="webhooks.set($event)" />
    <app-registro-integraciones
      class="mt-4"
      [credenciales]="credenciales()"
      [webhooks]="webhooks()"
    />
  `,
})
export class Integraciones {
  protected readonly credenciales = signal<Credencial[]>([]);
  protected readonly webhooks = signal<Webhook[]>([]);
}
