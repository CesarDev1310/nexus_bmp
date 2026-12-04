// Correos de identidad (sección 5): obligatorios y sin datos personales (RN-009).
import { Inject, Injectable } from '@nestjs/common';
import type { Transaccion } from '../../../shared/base-de-datos';
import { CONFIGURACION, type Configuracion } from '../../../shared/configuracion';
import { CorreoService } from '../../correo';
import { hashToken } from './tokens';

export interface Destinatario {
  usuarioId: string;
  empresaId: string | null;
  correo: string;
}

@Injectable()
export class Avisos {
  constructor(
    private readonly correo: CorreoService,
    @Inject(CONFIGURACION) private readonly configuracion: Configuracion,
  ) {}

  invitacion(trx: Transaccion, para: Destinatario, token: string): Promise<void> {
    return this.enviar(
      trx,
      para,
      `invitacion:${this.huella(token)}`,
      'NEXUS: active su cuenta',
      'Tiene una invitación a NEXUS. Active su cuenta dentro de las próximas 72 horas:\n' +
        `${this.enlace('activar', token)}`,
    );
  }

  recuperacion(trx: Transaccion, para: Destinatario, token: string): Promise<void> {
    return this.enviar(
      trx,
      para,
      `recuperacion:${this.huella(token)}`,
      'NEXUS: restablezca su contraseña',
      'Use este enlace, válido por 30 minutos y de un solo uso:\n' +
        `${this.enlace('restablecer', token)}\n` +
        'Si no lo pidió, ignore este correo.',
    );
  }

  bloqueo(trx: Transaccion, para: Destinatario, instante: Date): Promise<void> {
    return this.enviar(
      trx,
      para,
      `bloqueo:${para.usuarioId}:${instante.getTime()}`,
      'NEXUS: su cuenta fue bloqueada temporalmente',
      'Hubo varios intentos fallidos de ingreso. El bloqueo dura 15 minutos. También puede ' +
        `restablecer su contraseña:\n${this.configuracion.urlWeb}/recuperar`,
    );
  }

  contrasenaCambiada(trx: Transaccion, para: Destinatario, instante: Date): Promise<void> {
    return this.enviar(
      trx,
      para,
      `contrasena:${para.usuarioId}:${instante.getTime()}`,
      'NEXUS: su contraseña cambió',
      'La contraseña de su cuenta cambió y se cerraron las demás sesiones. Si no fue usted, ' +
        'comuníquese con su administrador.',
    );
  }

  segundoFactor(
    trx: Transaccion,
    para: Destinatario,
    cambio: 'activado' | 'restablecido',
    instante: Date,
  ): Promise<void> {
    return this.enviar(
      trx,
      para,
      `mfa:${para.usuarioId}:${instante.getTime()}`,
      `NEXUS: segundo factor ${cambio}`,
      `El segundo factor de su cuenta fue ${cambio}. Si no lo esperaba, comuníquese con su ` +
        'administrador.',
    );
  }

  private enlace(ruta: string, token: string): string {
    // En el fragmento: no llega a los registros del servidor ni a la cabecera Referer.
    return `${this.configuracion.urlWeb}/${ruta}#token=${token}`;
  }

  private huella(token: string): string {
    return hashToken(token).toString('hex').slice(0, 32);
  }

  private enviar(
    trx: Transaccion,
    para: Destinatario,
    claveEvento: string,
    asunto: string,
    texto: string,
  ): Promise<void> {
    return this.correo.encolar(trx, {
      claveEvento,
      empresaId: para.empresaId,
      operativo: false,
      destinatario: para.correo,
      asunto,
      texto,
    });
  }
}
