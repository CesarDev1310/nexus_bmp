import { ProveedorCorreo, ProveedorSms } from '../application/puertos';

/** Entrega el texto al simulador de correo, en `<número>@sms.nexus.test`. No sirve en producción. */
export class SmsSimulado extends ProveedorSms {
  readonly disponible = true;

  constructor(private readonly correo: ProveedorCorreo) {
    super();
  }

  enviar(telefono: string, texto: string): Promise<void> {
    return this.correo.enviar({
      destinatario: `${telefono.replace(/\D/g, '')}@sms.nexus.test`,
      asunto: 'Mensaje de texto simulado',
      texto,
    });
  }
}

export class SinSms extends ProveedorSms {
  readonly disponible = false;

  enviar(): Promise<void> {
    return Promise.reject(new Error('No hay proveedor de mensajes de texto'));
  }
}
