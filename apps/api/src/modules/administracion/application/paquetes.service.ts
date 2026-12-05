/** HU-080: entrega de los datos de una empresa y depuración al vencer su retención. */
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Readable } from 'node:stream';
import { configure, Uint8ArrayReader, Uint8ArrayWriter, ZipWriter } from '@zip.js/zip.js';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { Almacen } from '../../../shared/almacen';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { claveTenant } from '../../../shared/clave-tenant';
import { CONFIGURACION, type Configuracion } from '../../../shared/configuracion';
import { Conflicto, ErrorValidacion, RecursoNoEncontrado } from '../../../shared/errores';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Registro } from '../../../shared/registro';
import { Reloj } from '../../../shared/reloj';
import { Planificador } from '../../../shared/tareas';
import { type Accion, AuditoriaService, type Detalle } from '../../auditoria';
import { CorreoService, ProveedorSms } from '../../correo';
import { type Empresa, RepositorioEmpresas } from '../../empresas';
import { CuentasService, SuperadminService } from '../../identidad';
import { type Paquete, RepositorioPaquetes } from './repositorio-plataforma';

configure({ useWebWorkers: false });

export const HORAS_DE_ENLACE = 72;
export const HORAS_DE_BLOQUEO = 72;
const RESERVA_SEG = 900;
const MAXIMO_INTENTOS = 3;
const HORA_MS = 3_600_000;

export interface PedidoPaquete {
  correoRemitente: string;
  solicitudRecibidaEn: string;
  llamadaConfirmadaEn: string;
}

/** Lo que ve el Superadministrador: nunca el archivo, el enlace ni la clave (CA1). */
export interface VistaPaquete {
  id: string;
  estado: Paquete['estado'];
  correo: string;
  telefono: string;
  solicitudRecibidaEn: Date;
  llamadaConfirmadaEn: Date;
  verificadoPor: string;
  expiraEn: Date | null;
  fechaCreacion: Date;
}

const huella = (token: string): Buffer => createHash('sha256').update(token).digest();

/** Letras y números sin los que se confunden al dictarlos: unos 100 bits. */
function claveDictable(): string {
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const letras = [...randomBytes(20)].map((b) => alfabeto[b % alfabeto.length]).join('');
  return letras.replace(/(.{5})(?!$)/g, '$1-');
}

const contactoReciente = (empresa: Empresa, ahora: Date): boolean =>
  empresa.contactoCambiadoEn !== null &&
  ahora.getTime() - empresa.contactoCambiadoEn.getTime() < HORAS_DE_BLOQUEO * HORA_MS;

@Injectable()
export class PaquetesService implements OnModuleInit {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly almacen: Almacen,
    private readonly registro: Registro,
    private readonly planificador: Planificador,
    private readonly repositorio: RepositorioPaquetes,
    private readonly empresas: RepositorioEmpresas,
    private readonly cuentas: CuentasService,
    private readonly superadmins: SuperadminService,
    private readonly correo: CorreoService,
    private readonly sms: ProveedorSms,
    private readonly auditoria: AuditoriaService,
    @Inject(CONFIGURACION) private readonly configuracion: Configuracion,
  ) {}

  onModuleInit(): void {
    this.planificador.registrar({ nombre: 'paquetes', ejecutar: () => this.procesar() });
    this.planificador.registrar({ nombre: 'retencion', ejecutar: () => this.depurar() });
  }

  async listar(empresaId: string): Promise<VistaPaquete[]> {
    const nombres = new Map(
      (await this.superadmins.listar()).map((s) => [s.id, `${s.nombres} ${s.apellidos}`]),
    );
    return this.db.enEmpresa(empresaId, async (trx) =>
      (await this.repositorio.deEmpresa(trx, empresaId)).map((p) => ({
        id: p.id,
        estado: p.estado,
        correo: p.correo,
        telefono: p.telefono,
        solicitudRecibidaEn: p.solicitudRecibidaEn,
        llamadaConfirmadaEn: p.llamadaConfirmadaEn,
        verificadoPor: nombres.get(p.verificadoPor) ?? 'Superadministrador',
        expiraEn: p.expiraEn,
        fechaCreacion: p.fechaCreacion,
      })),
    );
  }

  /** CA2: solicitud desde el correo de contacto y confirmación por llamada (D-26). */
  solicitar(
    actorId: string,
    empresaId: string,
    pedido: PedidoPaquete,
    origen: OrigenPeticion,
  ): Promise<string> {
    if (!this.sms.disponible) {
      throw new Conflicto(
        'SIN_MENSAJERIA',
        'No hay proveedor de mensajes de texto para entregar la clave.',
      );
    }
    const ahora = this.reloj.ahora();
    const recibida = new Date(pedido.solicitudRecibidaEn);
    const llamada = new Date(pedido.llamadaConfirmadaEn);
    if (llamada > ahora || recibida > ahora) {
      throw new ErrorValidacion('Las fechas no pueden ser futuras.', 'llamadaConfirmadaEn');
    }
    if (llamada < recibida) {
      throw new ErrorValidacion(
        'La llamada confirma una solicitud ya recibida.',
        'llamadaConfirmadaEn',
      );
    }
    const id = randomUUID();
    return this.db.enEmpresa(empresaId, async (trx) => {
      const empresa = await this.empresa(trx, empresaId, true);
      if (empresa.depuradaEn || !empresa.correoContacto || !empresa.telefonoContacto) {
        throw new Conflicto('SIN_CONTACTO', 'La empresa no tiene datos de contacto vigentes.');
      }
      if (pedido.correoRemitente.toLowerCase() !== empresa.correoContacto.toLowerCase()) {
        throw new ErrorValidacion(
          'La solicitud debe llegar desde el correo de contacto registrado.',
          'correoRemitente',
        );
      }
      if (contactoReciente(empresa, ahora)) {
        throw new Conflicto(
          'CONTACTO_RECIENTE',
          'El contacto cambió hace menos de 72 horas; las entregas están bloqueadas.',
        );
      }
      const previos = await this.repositorio.deEmpresa(trx, empresaId);
      if (previos.some((p) => p.estado === 'Pendiente')) {
        throw new Conflicto('PAQUETE_EN_CURSO', 'Ya hay un paquete generándose.');
      }
      await this.repositorio.insertar(trx, {
        id,
        empresaId,
        correo: empresa.correoContacto,
        telefono: empresa.telefonoContacto,
        solicitudRecibidaEn: recibida,
        llamadaConfirmadaEn: llamada,
        verificadoPor: actorId,
        estado: 'Pendiente',
        intentos: 0,
        claveArchivo: null,
        expiraEn: null,
        fechaCreacion: ahora,
      });
      await this.auditar(trx, empresaId, actorId, 'paquete.solicitud', id, origen, {
        solicitudRecibidaEn: recibida.toISOString(),
        llamadaConfirmadaEn: llamada.toISOString(),
        verificadoPor: actorId,
      });
      return id;
    });
  }

  /** Genera lo pendiente y retira lo que ya venció. */
  async procesar(): Promise<void> {
    const instante = this.reloj.ahora();
    const empresas = await this.db.comoPlataforma((t) => this.repositorio.conTrabajo(t, instante));
    for (const empresaId of empresas) {
      const ahora = this.reloj.ahora();
      const reserva = new Date(ahora.getTime() + RESERVA_SEG * 1000);
      const { pendiente, vencidos } = await this.db.enEmpresa(empresaId, async (trx) => ({
        pendiente: await this.repositorio.reclamar(trx, ahora, reserva),
        vencidos: await this.repositorio.vencidos(trx, ahora),
      }));
      for (const paquete of vencidos) {
        if (paquete.claveArchivo) await this.almacen.eliminar(paquete.claveArchivo);
        await this.db.enEmpresa(empresaId, (trx) =>
          this.repositorio.actualizar(trx, paquete.id, {
            estado: 'Vencida',
            claveArchivo: null,
            tokenHash: null,
          }),
        );
      }
      if (pendiente) await this.generar(pendiente);
    }
  }

  /** El enlace público que recibe el contacto (CA4). El archivo viaja cifrado. */
  async descargar(token: string, origen: OrigenPeticion): Promise<Readable> {
    const hash = huella(token);
    const paquete = await this.db.comoPlataforma((trx) => this.repositorio.porToken(trx, hash));
    const ahora = this.reloj.ahora();
    if (
      !paquete?.claveArchivo ||
      paquete.estado !== 'Lista' ||
      !paquete.expiraEn ||
      ahora >= paquete.expiraEn
    ) {
      throw new RecursoNoEncontrado('paquete');
    }
    await this.db.enEmpresa(paquete.empresaId, async (trx) => {
      const empresa = await this.empresa(trx, paquete.empresaId);
      // Si el contacto cambió después, el enlace ya no es de quien corresponde.
      if (empresa.contactoCambiadoEn && empresa.contactoCambiadoEn > paquete.fechaCreacion) {
        throw new RecursoNoEncontrado('paquete');
      }
      await this.auditar(trx, paquete.empresaId, null, 'paquete.descarga', paquete.id, origen);
    });
    return this.almacen.leer(paquete.claveArchivo);
  }

  retencion(): Promise<number> {
    return this.db.sinEmpresa((trx) => this.repositorio.retencion(trx));
  }

  async fijarRetencion(actorId: string, anios: number, origen: OrigenPeticion): Promise<void> {
    await this.db.sinEmpresa(async (trx) => {
      const anterior = await this.repositorio.retencion(trx);
      await this.repositorio.fijarRetencion(trx, anios, actorId);
      await this.auditoria.registrar(
        trx,
        null,
        {
          usuarioId: actorId,
          accion: 'retencion.politica',
          entidad: 'retencion',
          entidadId: null,
          resultado: 'exito',
          cambios: [{ campo: 'anios', antes: String(anterior), despues: String(anios) }],
        },
        origen,
      );
    });
  }

  /**
   * CA3: borra los datos operativos de las empresas desactivadas hace más que la retención.
   * Cada depuración se audita; una ejecución pedida a mano se audita aunque no borre nada.
   */
  async depurar(actorId: string | null = null, origen?: OrigenPeticion): Promise<number> {
    const rastro = origen ?? { correlacionId: randomUUID(), ip: null };
    const anios = await this.retencion();
    const ahora = this.reloj.ahora();
    let depuradas = 0;
    for (const registrada of await this.db.comoPlataforma((t) => this.empresas.ids(t))) {
      const { id, estado, desactivadaEn, depuradaEn } = registrada;
      if (estado !== 'Desactivada' || depuradaEn || !desactivadaEn) continue;
      const limite = new Date(desactivadaEn);
      limite.setUTCFullYear(limite.getUTCFullYear() + anios);
      if (ahora < limite) continue;
      const archivos = await this.db.enEmpresa(id, async (trx) => {
        const claves = this.archivosDe(id, await this.repositorio.volcar(trx, true));
        if (!(await this.repositorio.depurar(trx, ahora))) return null;
        await this.auditar(trx, id, actorId, 'retencion.depuracion', id, rastro, {
          anios,
          archivos: claves.length,
        });
        return claves;
      });
      if (!archivos) continue;
      depuradas += 1;
      for (const clave of archivos) {
        try {
          await this.almacen.eliminar(clave);
        } catch (error) {
          this.registro.escribir('error', 'No se pudo borrar un archivo depurado', {
            empresaId: id,
            clave,
            tipo: (error as Error).name,
          });
        }
      }
    }
    if (actorId) {
      await this.db.sinEmpresa((trx) =>
        this.auditoria.registrar(
          trx,
          null,
          {
            usuarioId: actorId,
            accion: 'retencion.depuracion',
            entidad: 'retencion',
            entidadId: null,
            resultado: 'exito',
            detalle: { anios, empresas: depuradas },
          },
          rastro,
        ),
      );
    }
    return depuradas;
  }

  private async generar(paquete: Paquete): Promise<void> {
    const { empresaId, id } = paquete;
    const archivo = claveTenant(empresaId, 'paquetes', id);
    try {
      const vigente = await this.db.enEmpresa(empresaId, (trx) => this.empresa(trx, empresaId));
      if (vigente.contactoCambiadoEn && vigente.contactoCambiadoEn > paquete.fechaCreacion) {
        await this.db.enEmpresa(empresaId, (trx) =>
          this.repositorio.actualizar(trx, id, { estado: 'Anulada' }),
        );
        return;
      }
      const clave = claveDictable();
      const token = randomBytes(32).toString('base64url');
      const expiraEn = new Date(this.reloj.ahora().getTime() + HORAS_DE_ENLACE * HORA_MS);
      await this.almacen.guardar(
        archivo,
        await this.comprimir(empresaId, clave),
        'application/zip',
      );
      // Primero la clave: sin ella el enlace no sirve, y si falla se reintenta todo.
      await this.sms.enviar(
        paquete.telefono,
        `NEXUS: clave del paquete de datos ${clave}. Vence en ${HORAS_DE_ENLACE} horas.`,
      );
      await this.db.enEmpresa(empresaId, async (trx) => {
        await this.repositorio.actualizar(trx, id, {
          estado: 'Lista',
          claveArchivo: archivo,
          tokenHash: huella(token),
          expiraEn,
        });
        await this.correo.encolar(trx, {
          claveEvento: `paquete:${id}`,
          empresaId,
          operativo: false,
          destinatario: paquete.correo,
          asunto: 'NEXUS: paquete de datos de su empresa',
          texto: [
            'El paquete de datos que solicitó está listo.',
            `El enlace vence en ${HORAS_DE_ENLACE} horas. La clave llega por mensaje de texto.`,
            '',
            `${this.configuracion.urlWeb}/api/v1/paquetes/${token}`,
          ].join('\n'),
        });
        await this.auditar(trx, empresaId, paquete.verificadoPor, 'paquete.generacion', id, {
          correlacionId: randomUUID(),
          ip: null,
        });
      });
    } catch (error) {
      const intentos = paquete.intentos + 1;
      await this.db.enEmpresa(empresaId, (trx) =>
        this.repositorio.actualizar(trx, id, {
          intentos,
          estado: intentos >= MAXIMO_INTENTOS ? 'Fallida' : 'Pendiente',
        }),
      );
      this.registro.escribir('error', 'No se pudo generar un paquete de datos', {
        paqueteId: id,
        intentos,
        tipo: (error as Error).name,
      });
    }
  }

  /** Datos en JSON y archivos, en un ZIP cifrado con AES-256. Se arma en memoria. */
  private async comprimir(empresaId: string, clave: string): Promise<Buffer> {
    const { tablas, correos } = await this.db.enEmpresa(empresaId, async (trx) => ({
      tablas: await this.repositorio.volcar(trx),
      correos: [...(await this.cuentas.estados(trx)).values()].map((c) => ({
        usuarioId: c.usuarioId,
        correo: c.correo,
        estado: c.estado,
      })),
    }));
    const zip = new ZipWriter(new Uint8ArrayWriter(), { password: clave, encryptionStrength: 3 });
    const agregar = (nombre: string, contenido: Buffer) =>
      zip.add(nombre, new Uint8ArrayReader(contenido));
    const json = (valor: unknown) => Buffer.from(JSON.stringify(valor, null, 2), 'utf8');

    for (const [tabla, filas] of tablas) await agregar(`datos/${tabla}.json`, json(filas));
    await agregar('datos/cuentas.json', json(correos));
    for (const archivo of this.archivosDe(empresaId, tablas)) {
      const trozos: Buffer[] = [];
      for await (const trozo of await this.almacen.leer(archivo)) trozos.push(trozo as Buffer);
      await agregar(`archivos/${archivo.split('/').slice(2).join('/')}`, Buffer.concat(trozos));
    }
    return Buffer.from(await zip.close());
  }

  /** Cualquier valor que sea una clave de almacenamiento de esta empresa. */
  private archivosDe(empresaId: string, tablas: Map<string, Record<string, unknown>[]>): string[] {
    const prefijo = claveTenant(empresaId, 'x').slice(0, -1);
    const claves = new Set<string>();
    for (const filas of tablas.values()) {
      for (const fila of filas) {
        for (const valor of Object.values(fila)) {
          if (typeof valor === 'string' && valor.startsWith(prefijo)) claves.add(valor);
        }
      }
    }
    return [...claves].sort();
  }

  private async empresa(trx: Transaccion, id: string, bloquear = false): Promise<Empresa> {
    const empresa = await this.empresas.detalle(trx, id, bloquear);
    if (!empresa) throw new RecursoNoEncontrado('empresa', id);
    return empresa;
  }

  private auditar(
    trx: Transaccion,
    empresaId: string,
    actorId: string | null,
    accion: Accion,
    id: string,
    origen: OrigenPeticion,
    detalle?: Detalle,
  ): Promise<void> {
    return this.auditoria.registrar(
      trx,
      empresaId,
      {
        usuarioId: actorId,
        accion,
        entidad: 'paquete_datos',
        entidadId: id,
        resultado: 'exito',
        detalle,
      },
      origen,
    );
  }
}
