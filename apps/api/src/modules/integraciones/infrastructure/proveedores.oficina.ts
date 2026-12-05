/**
 * Adaptadores de Microsoft 365 (Graph) y Google Workspace. Verificados contra un simulador
 * local: probarlos contra los servicios reales exige registrar la aplicación OAuth en cada uno.
 */
import { Inject, Injectable } from '@nestjs/common';
import { CONFIGURACION, type Configuracion } from '../../../shared/configuracion';
import { sumarDias } from '../../../shared/fechas';
import { Reloj } from '../../../shared/reloj';
import {
  type Capacidades,
  type EventoDeDia,
  FalloDelProveedor,
  type IdProveedor,
  ProveedoresOficina,
  ProveedorOficina,
  type Tokens,
} from '../application/proveedor-oficina';

const PLAZO_MS = 10_000;

interface Cliente {
  clientId: string;
  clientSecret: string;
}

interface Direcciones {
  autorizacion: string;
  token: string;
  api: string;
}

interface RespuestaToken {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  id_token?: string;
}

abstract class ProveedorHttp extends ProveedorOficina {
  protected abstract readonly permisosBase: string[];
  protected abstract readonly permisos: Record<keyof Capacidades, string>;

  constructor(
    protected readonly cliente: Cliente | null,
    protected readonly urls: Direcciones,
    private readonly reloj: Reloj,
  ) {
    super();
  }

  get disponible(): boolean {
    return this.cliente !== null;
  }

  urlDeAutorizacion(
    estado: string,
    reto: string,
    redireccion: string,
    capacidades: Capacidades,
  ): string {
    const url = new URL(this.urls.autorizacion);
    const alcance = [
      ...this.permisosBase,
      ...(['calendario', 'correo'] as const)
        .filter((c) => capacidades[c])
        .map((c) => this.permisos[c]),
    ];
    url.search = new URLSearchParams({
      client_id: this.cliente!.clientId,
      redirect_uri: redireccion,
      response_type: 'code',
      scope: alcance.join(' '),
      state: estado,
      code_challenge: reto,
      code_challenge_method: 'S256',
      ...this.extraDeAutorizacion(),
    }).toString();
    return url.toString();
  }

  async canjear(
    codigo: string,
    verificador: string,
    redireccion: string,
  ): Promise<{ tokens: Tokens; cuenta: string }> {
    const respuesta = await this.token({
      grant_type: 'authorization_code',
      code: codigo,
      code_verifier: verificador,
      redirect_uri: redireccion,
    });
    return { tokens: this.tokensDe(respuesta, null), cuenta: cuentaDe(respuesta.id_token) };
  }

  async renovar(refresco: string): Promise<Tokens> {
    const respuesta = await this.token({ grant_type: 'refresh_token', refresh_token: refresco });
    return this.tokensDe(respuesta, refresco);
  }

  protected extraDeAutorizacion(): Record<string, string> {
    return {};
  }

  protected async llamar(
    url: string,
    opciones: RequestInit,
    admitidos: number[] = [],
  ): Promise<Response> {
    const respuesta = await fetch(url, {
      ...opciones,
      redirect: 'error',
      signal: AbortSignal.timeout(PLAZO_MS),
    }).catch(() => {
      throw new FalloDelProveedor('SIN_RESPUESTA');
    });
    if (!respuesta.ok && !admitidos.includes(respuesta.status)) {
      throw new FalloDelProveedor('PROVEEDOR_RECHAZO', respuesta.status);
    }
    return respuesta;
  }

  protected conToken(acceso: string, metodo: string, cuerpo?: object): RequestInit {
    return {
      method: metodo,
      headers: {
        Authorization: `Bearer ${acceso}`,
        ...(cuerpo ? { 'Content-Type': 'application/json' } : {}),
      },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined,
    };
  }

  private async token(datos: Record<string, string>): Promise<RespuestaToken> {
    const respuesta = await this.llamar(this.urls.token, {
      method: 'POST',
      body: new URLSearchParams({
        ...datos,
        client_id: this.cliente!.clientId,
        client_secret: this.cliente!.clientSecret,
      }),
    });
    return (await respuesta.json()) as RespuestaToken;
  }

  private tokensDe(respuesta: RespuestaToken, refrescoAnterior: string | null): Tokens {
    const refresco = respuesta.refresh_token ?? refrescoAnterior;
    if (!respuesta.access_token || !refresco) throw new FalloDelProveedor('SIN_TOKEN');
    return {
      acceso: respuesta.access_token,
      refresco,
      vence: this.reloj.ahora().getTime() + (respuesta.expires_in ?? 3600) * 1000,
    };
  }
}

/** El token de identidad llega directo del proveedor por TLS: solo se lee la dirección. */
function cuentaDe(identidad: string | undefined): string {
  try {
    const datos = JSON.parse(
      Buffer.from(identidad!.split('.')[1], 'base64url').toString(),
    ) as Record<string, string>;
    return datos.email ?? datos.preferred_username ?? 'Cuenta conectada';
  } catch {
    return 'Cuenta conectada';
  }
}

class Google extends ProveedorHttp {
  readonly id = 'google';
  readonly nombre = 'Google Workspace';
  readonly revocable = true;
  protected readonly permisosBase = ['openid', 'email'];
  protected readonly permisos = {
    calendario: 'https://www.googleapis.com/auth/calendar.events',
    correo: 'https://www.googleapis.com/auth/gmail.send',
  };

  constructor(
    cliente: Cliente | null,
    urls: Direcciones,
    private readonly urlRevocacion: string,
    reloj: Reloj,
  ) {
    super(cliente, urls, reloj);
  }

  protected override extraDeAutorizacion(): Record<string, string> {
    return { access_type: 'offline', prompt: 'consent' };
  }

  async revocar(refresco: string): Promise<void> {
    await this.llamar(this.urlRevocacion, {
      method: 'POST',
      body: new URLSearchParams({ token: refresco }),
    });
  }

  async guardarEvento(
    acceso: string,
    externoId: string | null,
    { titulo, dia }: EventoDeDia,
  ): Promise<string> {
    const base = `${this.urls.api}/calendar/v3/calendars/primary/events`;
    const respuesta = await this.llamar(
      externoId ? `${base}/${encodeURIComponent(externoId)}` : base,
      this.conToken(acceso, externoId ? 'PATCH' : 'POST', {
        summary: titulo,
        start: { date: dia },
        end: { date: sumarDias(dia, 1) },
      }),
    );
    return ((await respuesta.json()) as { id: string }).id;
  }

  async borrarEvento(acceso: string, externoId: string): Promise<void> {
    await this.llamar(
      `${this.urls.api}/calendar/v3/calendars/primary/events/${encodeURIComponent(externoId)}`,
      this.conToken(acceso, 'DELETE'),
      // Ya no existe: era lo que se buscaba.
      [404, 410],
    );
  }

  async enviarCorreo(
    acceso: string,
    { destinatario, asunto, texto }: { destinatario: string; asunto: string; texto: string },
  ): Promise<void> {
    const base64 = (valor: string) => Buffer.from(valor).toString('base64');
    const limpio = destinatario.replace(/[\r\n]/g, '');
    const mensaje = [
      `To: ${limpio}`,
      `Subject: =?UTF-8?B?${base64(asunto)}?=`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      base64(texto),
    ].join('\r\n');
    await this.llamar(
      `${this.urls.api}/gmail/v1/users/me/messages/send`,
      this.conToken(acceso, 'POST', { raw: Buffer.from(mensaje).toString('base64url') }),
    );
  }
}

class Microsoft extends ProveedorHttp {
  readonly id = 'microsoft';
  readonly nombre = 'Microsoft 365';
  /** La plataforma de identidad no permite revocar el token de una sola aplicación. */
  readonly revocable = false;
  protected readonly permisosBase = ['openid', 'email', 'offline_access'];
  protected readonly permisos = { calendario: 'Calendars.ReadWrite', correo: 'Mail.Send' };

  revocar(): Promise<void> {
    return Promise.resolve();
  }

  async guardarEvento(
    acceso: string,
    externoId: string | null,
    { titulo, dia }: EventoDeDia,
  ): Promise<string> {
    const base = `${this.urls.api}/v1.0/me/events`;
    const medianoche = (fecha: string) => ({ dateTime: `${fecha}T00:00:00`, timeZone: 'UTC' });
    const respuesta = await this.llamar(
      externoId ? `${base}/${encodeURIComponent(externoId)}` : base,
      this.conToken(acceso, externoId ? 'PATCH' : 'POST', {
        subject: titulo,
        isAllDay: true,
        start: medianoche(dia),
        end: medianoche(sumarDias(dia, 1)),
      }),
    );
    return ((await respuesta.json()) as { id: string }).id;
  }

  async borrarEvento(acceso: string, externoId: string): Promise<void> {
    await this.llamar(
      `${this.urls.api}/v1.0/me/events/${encodeURIComponent(externoId)}`,
      this.conToken(acceso, 'DELETE'),
      [404, 410],
    );
  }

  async enviarCorreo(
    acceso: string,
    { destinatario, asunto, texto }: { destinatario: string; asunto: string; texto: string },
  ): Promise<void> {
    await this.llamar(
      `${this.urls.api}/v1.0/me/sendMail`,
      this.conToken(acceso, 'POST', {
        message: {
          subject: asunto,
          body: { contentType: 'Text', content: texto },
          toRecipients: [{ emailAddress: { address: destinatario } }],
        },
      }),
    );
  }
}

@Injectable()
export class ProveedoresOficinaHttp extends ProveedoresOficina {
  private readonly proveedores: Record<IdProveedor, ProveedorOficina>;

  constructor(@Inject(CONFIGURACION) { oficina }: Configuracion, reloj: Reloj) {
    super();
    const { simulador } = oficina;
    const google = {
      autorizacion: 'https://accounts.google.com/o/oauth2/v2/auth',
      token: 'https://oauth2.googleapis.com/token',
      api: 'https://www.googleapis.com',
    };
    const microsoft = {
      autorizacion: 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize',
      token: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
      api: 'https://graph.microsoft.com',
    };
    const simulado = (nombre: string): Direcciones => ({
      autorizacion: `${simulador}/${nombre}/autorizar`,
      token: `${simulador}/${nombre}/token`,
      api: `${simulador}/${nombre}`,
    });
    this.proveedores = {
      microsoft: new Microsoft(
        oficina.microsoft,
        simulador ? simulado('microsoft') : microsoft,
        reloj,
      ),
      google: new Google(
        oficina.google,
        simulador ? simulado('google') : google,
        simulador ? `${simulador}/google/revocar` : 'https://oauth2.googleapis.com/revoke',
        reloj,
      ),
    };
  }

  de(id: IdProveedor): ProveedorOficina {
    return this.proveedores[id];
  }

  todos(): ProveedorOficina[] {
    return Object.values(this.proveedores);
  }
}
