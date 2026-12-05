/** HU-049 CA1: conectar con OAuth 2.0 (con PKCE) y desconectar. */
import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { cifrarSecreto, descifrarSecreto } from '../../../shared/cifrado';
import { CONFIGURACION, type Configuracion } from '../../../shared/configuracion';
import { Conflicto, ErrorValidacion, RecursoNoEncontrado } from '../../../shared/errores';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import type { ContextoAcceso } from '../../accesos';
import { type Accion, AuditoriaService, type Detalle } from '../../auditoria';
import {
  type Capacidades,
  FalloDelProveedor,
  type IdProveedor,
  ProveedoresOficina,
  type ProveedorOficina,
  type Tokens,
} from './proveedor-oficina';
import { type Conexion, RepositorioOficina } from './repositorio-oficina';

const VIGENCIA_AUTORIZACION_MS = 10 * 60_000;
const MARGEN_RENOVACION_MS = 60_000;

export interface EstadoOficina {
  proveedores: { id: IdProveedor; nombre: string; disponible: boolean; revocable: boolean }[];
  conexion: Omit<Conexion, 'tokens'> | null;
}

const resumen = (valor: string) => createHash('sha256').update(valor).digest('hex');

@Injectable()
export class OficinaService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    @Inject(CONFIGURACION) private readonly configuracion: Configuracion,
    private readonly repositorio: RepositorioOficina,
    private readonly proveedores: ProveedoresOficina,
    private readonly auditoria: AuditoriaService,
  ) {}

  estado(empresaId: string): Promise<EstadoOficina> {
    return this.db.enEmpresa(empresaId, async (trx) => {
      const conexion = await this.repositorio.conexion(trx);
      const publica = conexion && (({ tokens: _, ...resto }) => resto)(conexion);
      return {
        proveedores: this.proveedores
          .todos()
          .map(({ id, nombre, disponible, revocable }) => ({ id, nombre, disponible, revocable })),
        conexion: publica,
      };
    });
  }

  /** La dirección del proveedor a la que debe ir el navegador. */
  async autorizar(
    acceso: ContextoAcceso,
    proveedorId: IdProveedor,
    capacidades: Capacidades,
  ): Promise<{ url: string }> {
    const proveedor = this.disponible(proveedorId);
    if (!capacidades.calendario && !capacidades.correo) {
      throw new ErrorValidacion('Elija al menos una capacidad.', 'calendario');
    }
    const estado = randomBytes(32).toString('base64url');
    const verificador = randomBytes(32).toString('base64url');
    const reto = createHash('sha256').update(verificador).digest('base64url');
    await this.db.enEmpresa(acceso.empresaId, (trx) =>
      this.repositorio.guardarAutorizacion(trx, acceso.empresaId, resumen(estado), {
        ...capacidades,
        proveedor: proveedorId,
        verificador: this.cifrar(verificador),
        usuarioId: acceso.usuarioId,
        vence: new Date(this.reloj.ahora().getTime() + VIGENCIA_AUTORIZACION_MS),
      }),
    );
    return {
      url: proveedor.urlDeAutorizacion(estado, reto, this.redireccion(), capacidades),
    };
  }

  /** El navegador vuelve del proveedor con el código. */
  async completar(
    acceso: ContextoAcceso,
    estado: string,
    codigo: string,
    origen: OrigenPeticion,
  ): Promise<void> {
    const autorizacion = await this.db.enEmpresa(acceso.empresaId, (trx) =>
      this.repositorio.consumirAutorizacion(trx, resumen(estado)),
    );
    // Solo la termina quien la empezó.
    if (
      !autorizacion ||
      autorizacion.usuarioId !== acceso.usuarioId ||
      autorizacion.vence < this.reloj.ahora()
    ) {
      throw new ErrorValidacion('La autorización venció. Inicie la conexión otra vez.', 'estado');
    }
    const proveedor = this.disponible(autorizacion.proveedor);
    const { tokens, cuenta } = await proveedor
      .canjear(codigo, this.descifrar(autorizacion.verificador), this.redireccion())
      .catch((error: unknown) => {
        if (!(error instanceof FalloDelProveedor)) throw error;
        throw new Conflicto('PROVEEDOR_RECHAZO', `${proveedor.nombre} no aceptó la conexión.`);
      });

    const anterior = await this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const actual = await this.repositorio.conexion(trx, true);
      await this.repositorio.desconectar(trx);
      await this.repositorio.conectar(
        trx,
        acceso.empresaId,
        {
          proveedor: autorizacion.proveedor,
          cuenta: cuenta.slice(0, 254),
          tokens: this.cifrarTokens(tokens),
          calendario: autorizacion.calendario,
          correo: autorizacion.correo,
          fechaConexion: this.reloj.ahora(),
          ultimoError: null,
        },
        acceso.usuarioId,
      );
      await this.auditar(trx, acceso, 'oficina.conexion', origen, {
        proveedor: autorizacion.proveedor,
        cuenta,
        calendario: autorizacion.calendario,
        correo: autorizacion.correo,
      });
      return actual;
    });
    if (anterior) await this.revocar(anterior);
  }

  /** CA1: desconectar revoca los tokens y los olvida. */
  async desconectar(acceso: ContextoAcceso, origen: OrigenPeticion): Promise<void> {
    const conexion = await this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const actual = await this.repositorio.conexion(trx, true);
      if (!actual) throw new RecursoNoEncontrado('conexion', null);
      await this.repositorio.desconectar(trx);
      await this.auditar(trx, acceso, 'oficina.desconexion', origen, {
        proveedor: actual.proveedor,
      });
      return actual;
    });
    await this.revocar(conexion);
  }

  /** Un token de acceso vigente de la conexión, renovándolo si hace falta. */
  async accesoVigente(empresaId: string, conexion: Conexion): Promise<string> {
    const tokens = JSON.parse(this.descifrar(conexion.tokens)) as Tokens;
    if (tokens.vence - this.reloj.ahora().getTime() > MARGEN_RENOVACION_MS) return tokens.acceso;
    const nuevos = await this.proveedores.de(conexion.proveedor).renovar(tokens.refresco);
    await this.db.enEmpresa(empresaId, (trx) =>
      this.repositorio.guardarTokens(trx, this.cifrarTokens(nuevos)),
    );
    return nuevos.acceso;
  }

  /** Si el proveedor no responde, los tokens ya se borraron aquí igualmente. */
  private async revocar(conexion: Conexion): Promise<void> {
    const { refresco } = JSON.parse(this.descifrar(conexion.tokens)) as Tokens;
    const proveedor = this.proveedores.de(conexion.proveedor);
    if (!proveedor.revocable || !proveedor.disponible) return;
    await proveedor.revocar(refresco).catch((error: unknown) => {
      if (!(error instanceof FalloDelProveedor)) throw error;
    });
  }

  private disponible(id: IdProveedor): ProveedorOficina {
    const proveedor = this.proveedores.de(id);
    if (!proveedor.disponible) {
      throw new Conflicto(
        'PROVEEDOR_SIN_CONFIGURAR',
        `La conexión con ${proveedor.nombre} todavía no está configurada en la plataforma.`,
      );
    }
    return proveedor;
  }

  private redireccion(): string {
    return `${this.configuracion.urlWeb}/configuracion/integraciones`;
  }

  private cifrarTokens(tokens: Tokens): Buffer {
    return this.cifrar(JSON.stringify(tokens));
  }

  private cifrar(texto: string): Buffer {
    return cifrarSecreto(Buffer.from(texto), this.configuracion.claveCifrado);
  }

  private descifrar(cifrado: Buffer): string {
    return descifrarSecreto(cifrado, this.configuracion.claveCifrado).toString();
  }

  private auditar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    accion: Accion,
    origen: OrigenPeticion,
    detalle: Detalle,
  ): Promise<void> {
    return this.auditoria.registrar(
      trx,
      acceso.empresaId,
      {
        usuarioId: acceso.usuarioId,
        accion,
        entidad: 'empresa',
        entidadId: acceso.empresaId,
        resultado: 'exito',
        detalle,
      },
      origen,
    );
  }
}
