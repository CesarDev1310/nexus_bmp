import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AvisoExpiracion } from './sesion/aviso-expiracion';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, AvisoExpiracion],
  template: `
    <router-outlet />
    <app-aviso-expiracion />
  `,
})
export class App {}
