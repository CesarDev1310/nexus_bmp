import { Component, input } from '@angular/core';
import { ControlContainer, FormsModule, NgForm } from '@angular/forms';
import type { Envio } from '../../nucleo/envio';
import { Campo } from '../../ui/campo';

export interface DatosEmpresa {
  razonSocial: string;
  nombreComercial: string;
  identificadorTributario: string;
  pais: string;
  direccion: string;
  moneda: string;
  zonaHoraria: string;
  correoContacto: string;
  telefonoContacto: string;
}

export const CAMPOS_EMPRESA: {
  clave: keyof DatosEmpresa;
  etiqueta: string;
  ayuda?: string;
  largo: number;
}[] = [
  { clave: 'razonSocial', etiqueta: 'Razón social', largo: 150 },
  { clave: 'nombreComercial', etiqueta: 'Nombre comercial', largo: 150 },
  {
    clave: 'identificadorTributario',
    etiqueta: 'Identificador tributario',
    ayuda: 'En Perú, el RUC de 11 dígitos.',
    largo: 20,
  },
  { clave: 'pais', etiqueta: 'País', ayuda: 'Código de dos letras, por ejemplo PE.', largo: 2 },
  { clave: 'direccion', etiqueta: 'Dirección', largo: 250 },
  { clave: 'moneda', etiqueta: 'Moneda base', ayuda: 'Código ISO, por ejemplo PEN.', largo: 3 },
  { clave: 'zonaHoraria', etiqueta: 'Zona horaria', ayuda: 'Por ejemplo America/Lima.', largo: 60 },
  { clave: 'correoContacto', etiqueta: 'Correo de contacto', largo: 254 },
  { clave: 'telefonoContacto', etiqueta: 'Teléfono de contacto', largo: 30 },
];

export const empresaVacia = (): DatosEmpresa => ({
  razonSocial: '',
  nombreComercial: '',
  identificadorTributario: '',
  pais: 'PE',
  direccion: '',
  moneda: 'PEN',
  zonaHoraria: 'America/Lima',
  correoContacto: '',
  telefonoContacto: '',
});

export const soloDatos = (origen: DatosEmpresa): DatosEmpresa =>
  Object.fromEntries(
    CAMPOS_EMPRESA.map((c) => [c.clave, origen[c.clave]]),
  ) as unknown as DatosEmpresa;

@Component({
  selector: 'app-datos-empresa',
  imports: [FormsModule, Campo],
  viewProviders: [{ provide: ControlContainer, useExisting: NgForm }],
  host: { class: 'grid gap-4 sm:grid-cols-2' },
  template: `
    @for (campo of campos; track campo.clave) {
      <app-campo
        [etiqueta]="campo.etiqueta"
        [ayuda]="campo.ayuda"
        [obligatorio]="true"
        [error]="envio().errorDe(campo.clave)"
      >
        <input
          class="campo"
          [name]="campo.clave"
          [attr.maxlength]="campo.largo"
          [(ngModel)]="datos()[campo.clave]"
        />
      </app-campo>
    }
  `,
})
export class CamposEmpresa {
  readonly datos = input.required<DatosEmpresa>();
  readonly envio = input.required<Envio>();
  protected readonly campos = CAMPOS_EMPRESA;
}
