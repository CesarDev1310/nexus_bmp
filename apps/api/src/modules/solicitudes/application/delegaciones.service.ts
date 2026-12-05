/** HU-059: un aprobador encarga sus decisiones a otra persona mientras está ausente. */
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import {
  AccesoDenegado,
  Conflicto,
  ErrorValidacion,
  RecursoNoEncontrado,
} from '../../../shared/errores';
import { diaEn } from '../../../shared/fechas';
import { idempotente } from '../../../shared/idempotencia';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import { AccesosService, type ContextoAcceso } from '../../accesos';
import { type Accion, AuditoriaService, type Detalle } from '../../auditoria';
import { RepositorioEmpresas } from '../../empresas';
import { DirectorioService } from '../../organizacion';
import { conflicto, type Delegacion, periodoInvalido, vigente } from '../domain/delegacion';
import { EtapasService } from './etapas.service';
import { RepositorioDelegaciones } from './repositorios';

export type EstadoDelegacion = 'Programada' | 'Vigente' | 'Finalizada' | 'Anulada';

export interface VistaDelegacion {
  id: string;
  titular: { id: string; nombre: string };
  delegado: { id: string; nombre: string };
  desde: string;
  hasta: string;
  estado: EstadoDelegacion;
}

export interface Delegaciones {
  /** El día de hoy para la empresa. */
  hoy: string;
  delegaciones: VistaDelegacion[];
  /** En quién puede delegar (D-23). */
  candidatos: { id: string; nombre: string }[];
}

function estadoDe(d: Delegacion, hoy: string): EstadoDelegacion {
  if (d.anuladaEn) return 'Anulada';
  if (vigente(d, hoy)) return 'Vigente';
  return d.desde > hoy ? 'Programada' : 'Finalizada';
}

@Injectable()
export class DelegacionesService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioDelegaciones,
    private readonly empresas: RepositorioEmpresas,
    private readonly accesos: AccesosService,
    private readonly directorio: DirectorioService,
    private readonly etapas: EtapasService,
    private readonly auditoria: AuditoriaService,
  ) {}

  /** Las propias: las que dio y las que recibió. */
  listar(acceso: ContextoAcceso): Promise<Delegaciones> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const hoy = await this.hoy(trx, acceso.empresaId);
      const personas = await this.directorio.integrantes(trx);
      const persona = (id: string) => ({ id, nombre: personas.get(id)?.nombre ?? '' });
      const elegibles = await this.accesos.elegibles(trx, [...personas.keys()]);
      elegibles.delete(acceso.usuarioId);
      return {
        hoy,
        delegaciones: (await this.repositorio.de(trx, acceso.usuarioId)).map((d) => ({
          id: d.id,
          titular: persona(d.titularId),
          delegado: persona(d.delegadoId),
          desde: d.desde,
          hasta: d.hasta,
          estado: estadoDe(d, hoy),
        })),
        candidatos: [...elegibles]
          .map(persona)
          .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
      };
    });
  }

  crear(
    acceso: ContextoAcceso,
    datos: { delegadoId: string; desde: string; hasta: string },
    clave: string | undefined,
    origen: OrigenPeticion,
  ): Promise<string> {
    const { empresaId, usuarioId } = acceso;
    const reintento = {
      empresaId,
      usuarioId,
      clave,
      contenido: ['delegar', datos.delegadoId, datos.desde, datos.hasta],
      ahora: this.reloj.ahora(),
    };
    return this.db.enEmpresa(empresaId, (trx) =>
      idempotente(trx, reintento, async () => {
        // Serializa las delegaciones de la empresa: así no se forman cadenas a la vez.
        await this.empresas.detalle(trx, empresaId, true);
        if (!(await this.accesos.esElegible(trx, usuarioId))) {
          throw new AccesoDenegado('delegacion');
        }
        const hoy = await this.hoy(trx, empresaId);
        const periodo = { titularId: usuarioId, ...datos };
        const problema = periodoInvalido(periodo, hoy);
        if (problema) throw new ErrorValidacion(problema.mensaje, problema.campo);
        if (!(await this.accesos.esElegible(trx, datos.delegadoId))) {
          throw new ErrorValidacion(
            'Elija un usuario activo que no sea solo Auditor.',
            'delegadoId',
          );
        }
        const cruce = conflicto(periodo, await this.repositorio.abiertas(trx, hoy));
        if (cruce) throw new Conflicto('DELEGACION_EN_CONFLICTO', cruce, 'delegadoId');

        const id = randomUUID();
        await this.repositorio.insertar(trx, empresaId, {
          id,
          ...periodo,
          fechaCreacion: this.reloj.ahora(),
          anuladaEn: null,
        });
        await this.auditar(trx, acceso, 'delegacion.creacion', id, origen, datos);
        await this.etapas.repartirDelegadas(trx);
        return id;
      }),
    );
  }

  /** Solo quien delegó; las etapas abiertas vuelven a sus manos sin reiniciar el plazo. */
  anular(acceso: ContextoAcceso, id: string, origen: OrigenPeticion): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      await this.empresas.detalle(trx, acceso.empresaId, true);
      const delegacion = await this.repositorio.buscar(trx, id);
      if (!delegacion || delegacion.titularId !== acceso.usuarioId) {
        throw new RecursoNoEncontrado('delegacion', id);
      }
      const hoy = await this.hoy(trx, acceso.empresaId);
      if (delegacion.anuladaEn || delegacion.hasta < hoy) {
        throw new Conflicto('ESTADO_CAMBIADO', 'La delegación ya terminó.');
      }
      await this.repositorio.anular(trx, id, this.reloj.ahora());
      await this.auditar(trx, acceso, 'delegacion.anulacion', id, origen, {
        delegadoId: delegacion.delegadoId,
      });
    });
  }

  private async hoy(trx: Transaccion, empresaId: string): Promise<string> {
    const empresa = await this.empresas.detalle(trx, empresaId);
    return diaEn(empresa?.zonaHoraria ?? 'UTC', this.reloj.ahora());
  }

  private auditar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    accion: Accion,
    id: string,
    origen: OrigenPeticion,
    detalle: Detalle,
  ): Promise<void> {
    return this.auditoria.registrar(
      trx,
      acceso.empresaId,
      {
        usuarioId: acceso.usuarioId,
        accion,
        entidad: 'delegacion',
        entidadId: id,
        resultado: 'exito',
        detalle,
      },
      origen,
    );
  }
}
