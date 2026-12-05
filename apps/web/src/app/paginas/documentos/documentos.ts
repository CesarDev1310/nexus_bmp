import { Component } from '@angular/core';
import { RepositorioDocumentos } from './repositorio';

@Component({
  selector: 'app-documentos',
  imports: [RepositorioDocumentos],
  template: `
    <h1 class="titulo">Documentos</h1>
    <div class="tarjeta mt-4"><app-repositorio-documentos /></div>
  `,
})
export class Documentos {}
