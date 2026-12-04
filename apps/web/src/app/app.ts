import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AvisoExpiracion } from './sesion/aviso-expiracion';
import { Confirmacion } from './ui/confirmacion';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, AvisoExpiracion, Confirmacion],
  template: `
    <router-outlet />
    <app-confirmacion />
    <app-aviso-expiracion />
  `,
})
export class App {}
