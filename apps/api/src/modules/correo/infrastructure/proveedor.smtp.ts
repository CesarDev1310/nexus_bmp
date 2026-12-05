import { Inject, Injectable } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { CONFIGURACION, type Configuracion } from '../../../shared/configuracion';
import { type Mensaje, ProveedorCorreo } from '../application/puertos';

@Injectable()
export class ProveedorSmtp extends ProveedorCorreo {
  private readonly transporte: Transporter;
  private readonly remitente: string;

  constructor(@Inject(CONFIGURACION) configuracion: Configuracion) {
    super();
    const { host, puerto, usuario, password, remitente } = configuracion.correo;
    this.remitente = remitente;
    this.transporte = createTransport({
      host,
      port: puerto,
      secure: puerto === 465,
      // Con credenciales (proveedor real) se exige TLS.
      requireTLS: usuario !== null && puerto !== 465,
      auth: usuario ? { user: usuario, pass: password ?? '' } : undefined,
      connectionTimeout: 5000,
      socketTimeout: 10000,
    });
  }

  async enviar({ destinatario, asunto, texto }: Mensaje): Promise<void> {
    await this.transporte.sendMail({
      from: this.remitente,
      to: destinatario,
      subject: asunto,
      text: texto,
    });
  }
}
