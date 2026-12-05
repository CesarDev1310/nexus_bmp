/** HU-030: activos, a quién están asignados y sus mantenimientos. */
import { randomUUID } from 'node:crypto';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { decimal } from '../../../shared/dinero';
import {
  Conflicto,
  ConflictoVersion,
  ErrorValidacion,
  RecursoNoEncontrado,
} from '../../../shared/errores';
import { diaEn } from '../../../shared/fechas';
import { idempotente } from '../../../shared/idempotencia';
import {
  type ConsultaPaginada,
  desplazamiento,
  type Pagina,
  pagina,
} from '../../../shared/paginacion';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import { AccesosService, type Alcance, type ContextoAcceso } from '../../accesos';
import { type Accion, AuditoriaService, type Cambio, diferencias } from '../../auditoria';
import { RepositorioEmpresas } from '../../empresas';
import { DirectorioService, ProcesosDeOrganizacion } from '../../organizacion';
import {
  type AccionActivo,
  ACCIONES_ACTIVO,
  destino,
  type TipoMantenimiento,
} from '../domain/activo';
import {
  type Activo,
  type FiltroActivos,
  type Mantenimiento,
  RepositorioActivos,
  type ResponsablesVisibles,
} from './repositorio-activos';

const AMPLITUD: Record<Alcance, number> = { propios: 0, area: 1, empresa: 2 };

export type DatosActivo = Pick<Activo, 'codigo' | 'descripcion' | 'serie' | 'ubicacion'>;

export interface DatosMantenimiento {
  tipo: TipoMantenimiento;
  fecha: string;
  detalle: string;
  costo: string;
}

interface Referencia {
  id: string;
  nombre: string;
}

export interface CriteriosActivos extends Pick<
  FiltroActivos,
  'buscar' | 'estado' | 'responsableId' | 'desde' | 'hasta'
> {
  /** El área de quien lo tiene asignado. */
  areaId?: string;
}

export interface ActivoExportado extends Omit<Activo, 'responsableId'> {
  responsable: string | null;
  area: string | null;
}

export interface VistaActivo extends Omit<Activo, 'responsableId'> {
  responsable: Referencia | null;
  /** Las que admite su estado y la persona puede ejecutar. */
  acciones: AccionActivo[];
}

export interface DetalleActivo extends VistaActivo {
  puedeEditar: boolean;
  historial: {
    accion: string;
    estado: string;
    responsable: Referencia | null;
    comentario: string;
    usuario: Referencia;
    fecha: Date;
  }[];
  mantenimientos: (Omit<Mantenimiento, 'registradoPor'> & { registradoPor: Referencia })[];
}

@Injectable()
export class ActivosService implements OnModuleInit {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioActivos,
    private readonly accesos: AccesosService,
    private readonly directorio: DirectorioService,
    private readonly organizacion: ProcesosDeOrganizacion,
    private readonly empresas: RepositorioEmpresas,
    private readonly auditoria: AuditoriaService,
  ) {}

  onModuleInit(): void {
    this.organizacion.alListarPendientes(async (trx, usuarioId) =>
      (await this.repositorio.asignadosA(trx, usuarioId)).map(
        (a) => `Activo ${a.codigo} (${a.descripcion})`,
      ),
    );
    this.organizacion.alExportarDatos(async (trx, usuarioId) => ({
      titulo: 'Activos a su cargo',
      filas: [
        ['Código', 'Descripción', 'Estado'],
        ...(await this.repositorio.asignadosA(trx, usuarioId)).map((a) => [
          a.codigo,
          a.descripcion,
          a.estado,
        ]),
      ],
    }));
  }

  listar(
    acceso: ContextoAcceso,
    criterios: CriteriosActivos,
    consulta: ConsultaPaginada,
  ): Promise<Pagina<VistaActivo>> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const visibles = await this.visibles(trx, acceso);
      const filtro = await this.filtroDe(trx, acceso, criterios);
      const activos = await this.repositorio.listar(
        trx,
        visibles,
        filtro,
        consulta.tamano,
        desplazamiento(consulta),
      );
      return pagina(
        await this.vistas(trx, acceso, activos),
        await this.repositorio.contar(trx, visibles, filtro),
        consulta,
      );
    });
  }

  detalle(acceso: ContextoAcceso, id: string): Promise<DetalleActivo> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const activo = await this.visible(trx, acceso, id);
      const [vista] = await this.vistas(trx, acceso, [activo]);
      const eventos = await this.repositorio.eventos(trx, id);
      const mantenimientos = await this.repositorio.mantenimientos(trx, id);
      const personas = await this.directorio.integrantes(trx);
      const persona = (usuarioId: string) => ({
        id: usuarioId,
        nombre: personas.get(usuarioId)?.nombre ?? '',
      });
      return {
        ...vista,
        puedeEditar: acceso.efectivos.permisos.has('inventario.editar'),
        historial: eventos.map(({ usuarioId, responsableId, ...e }) => ({
          ...e,
          usuario: persona(usuarioId),
          responsable: responsableId ? persona(responsableId) : null,
        })),
        mantenimientos: mantenimientos.map((m) => ({
          ...m,
          registradoPor: persona(m.registradoPor),
        })),
      };
    });
  }

  /** Con las reglas de exportación: el menor de los alcances de consultar y exportar. */
  async contarParaExportar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    criterios: CriteriosActivos,
  ): Promise<number> {
    return this.repositorio.contar(
      trx,
      await this.visibles(trx, acceso, 'inventario.exportar'),
      await this.filtroDe(trx, acceso, criterios),
    );
  }

  async paraExportar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    criterios: CriteriosActivos,
    limite: number,
  ): Promise<ActivoExportado[]> {
    const activos = await this.repositorio.listar(
      trx,
      await this.visibles(trx, acceso, 'inventario.exportar'),
      await this.filtroDe(trx, acceso, criterios),
      limite,
      0,
    );
    const personas = await this.directorio.integrantes(trx);
    const areas = await this.directorio.nombresDeAreas(trx);
    return activos.map(({ responsableId, ...activo }) => {
      const persona = responsableId ? personas.get(responsableId) : undefined;
      return {
        ...activo,
        responsable: persona?.nombre ?? null,
        area: areas.get(persona?.areaId ?? '') ?? null,
      };
    });
  }

  /** Quienes tienen algún activo que esta persona puede ver. */
  async responsablesALaVista(trx: Transaccion, acceso: ContextoAcceso): Promise<string[]> {
    return this.repositorio.responsables(trx, await this.visibles(trx, acceso));
  }

  private async filtroDe(
    trx: Transaccion,
    acceso: ContextoAcceso,
    { areaId, ...criterios }: CriteriosActivos,
  ): Promise<FiltroActivos> {
    const empresa = await this.empresas.detalle(trx, acceso.empresaId);
    const filtro: FiltroActivos = { ...criterios, zonaHoraria: empresa!.zonaHoraria };
    if (areaId) {
      const personas = await this.directorio.integrantes(trx);
      filtro.delArea = [...personas].filter(([, p]) => p.areaId === areaId).map(([id]) => id);
    }
    return filtro;
  }

  /** A quién se puede asignar un activo. */
  responsables(acceso: ContextoAcceso): Promise<Referencia[]> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const personas = await this.directorio.integrantes(trx);
      const elegibles = await this.accesos.elegibles(trx, [...personas.keys()]);
      return [...elegibles]
        .map((id) => ({ id, nombre: personas.get(id)!.nombre }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    });
  }

  crear(
    acceso: ContextoAcceso,
    datos: DatosActivo,
    clave: string | undefined,
    origen: OrigenPeticion,
  ): Promise<string> {
    const { empresaId, usuarioId } = acceso;
    const ahora = this.reloj.ahora();
    const reintento = { empresaId, usuarioId, clave, contenido: ['activo', datos], ahora };
    return this.db.enEmpresa(empresaId, (trx) =>
      idempotente(trx, reintento, async () => {
        const activo: Activo = {
          id: randomUUID(),
          ...datos,
          responsableId: null,
          estado: 'Disponible',
          version: 1,
        };
        if (!(await this.repositorio.insertar(trx, empresaId, activo, usuarioId, ahora))) {
          throw codigoRepetido();
        }
        await this.anotar(trx, acceso, activo, 'alta', '');
        await this.auditar(trx, acceso, 'activo.creacion', activo.id, origen);
        return activo.id;
      }),
    );
  }

  editar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    datos: DatosActivo,
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const actual = await this.editable(trx, acceso, id, version);
      const nuevo: Activo = { ...actual, ...datos };
      await this.guardar(trx, acceso, nuevo);
      const cambios = diferencias<Activo>(actual, nuevo, [
        'codigo',
        'descripcion',
        'serie',
        'ubicacion',
      ]);
      await this.auditar(trx, acceso, 'activo.modificacion', id, origen, cambios);
    });
  }

  /** CA1 y CA2: asignar, devolver, enviar a mantenimiento, traerlo de vuelta o darlo de baja. */
  cambiar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    accion: AccionActivo,
    datos: { responsableId: string | null; comentario: string },
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const actual = await this.editable(trx, acceso, id, version);
      const estado = destino(actual.estado, accion, actual.responsableId !== null);
      if (!estado) {
        throw new Conflicto(
          'TRANSICION_INVALIDA',
          `Un activo ${actual.estado.toLowerCase()} no admite esta acción.`,
        );
      }
      let responsableId = actual.responsableId;
      if (accion === 'asignar') {
        if (!datos.responsableId || !(await this.accesos.esElegible(trx, datos.responsableId))) {
          throw new ErrorValidacion('Elija un usuario activo.', 'responsableId');
        }
        responsableId = datos.responsableId;
      }
      if (accion === 'devolver') responsableId = null;
      if (accion === 'baja' && !datos.comentario) {
        throw new ErrorValidacion('Indique el motivo de la baja.', 'comentario');
      }
      const nuevo: Activo = { ...actual, estado, responsableId };
      await this.guardar(trx, acceso, nuevo);
      await this.anotar(trx, acceso, nuevo, accion, datos.comentario);
      const cambios = diferencias<Activo>(actual, nuevo, ['estado', 'responsableId']);
      await this.auditar(trx, acceso, 'activo.estado', id, origen, cambios);
    });
  }

  /** CA3: solo se agregan; no se editan ni se borran. */
  registrarMantenimiento(
    acceso: ContextoAcceso,
    id: string,
    datos: DatosMantenimiento,
    clave: string | undefined,
    origen: OrigenPeticion,
  ): Promise<string> {
    const { empresaId, usuarioId } = acceso;
    const ahora = this.reloj.ahora();
    const reintento = {
      empresaId,
      usuarioId,
      clave,
      contenido: ['mantenimiento', id, datos],
      ahora,
    };
    return this.db.enEmpresa(empresaId, (trx) =>
      idempotente(trx, reintento, async () => {
        await this.visible(trx, acceso, id);
        const costo = decimal(datos.costo, 2);
        if (costo === null || costo.startsWith('-')) {
          throw new ErrorValidacion('Ingrese un costo no negativo.', 'costo');
        }
        const empresa = await this.empresas.detalle(trx, empresaId);
        if (datos.fecha > diaEn(empresa!.zonaHoraria, ahora)) {
          throw new ErrorValidacion('La fecha no puede ser futura.', 'fecha');
        }
        const mantenimiento: Mantenimiento = {
          ...datos,
          id: randomUUID(),
          costo,
          registradoPor: usuarioId,
          fechaRegistro: ahora,
        };
        await this.repositorio.registrarMantenimiento(trx, empresaId, id, mantenimiento);
        await this.auditar(trx, acceso, 'activo.mantenimiento', id, origen);
        return mantenimiento.id;
      }),
    );
  }

  /** Con alcance de área solo se ven los activos de las personas de sus áreas y los propios. */
  private async visibles(
    trx: Transaccion,
    acceso: ContextoAcceso,
    otro?: string,
  ): Promise<ResponsablesVisibles> {
    const [alcance] = ['inventario.consultar', ...(otro ? [otro] : [])]
      .map((clave) => acceso.efectivos.permisos.get(clave) ?? 'propios')
      .sort((a, b) => AMPLITUD[a] - AMPLITUD[b]);
    if (alcance === 'empresa') return null;
    const areas = new Set(
      alcance === 'area' ? await this.directorio.areasVisibles(trx, acceso.usuarioId) : [],
    );
    const personas = await this.directorio.integrantes(trx);
    return [
      acceso.usuarioId,
      ...[...personas].filter(([, p]) => p.areaId && areas.has(p.areaId)).map(([id]) => id),
    ];
  }

  private async visible(
    trx: Transaccion,
    acceso: ContextoAcceso,
    id: string,
    bloquear = false,
  ): Promise<Activo> {
    const activo = await this.repositorio.buscar(trx, id, bloquear);
    const visibles = activo ? await this.visibles(trx, acceso) : null;
    if (!activo || (visibles && !visibles.includes(activo.responsableId ?? ''))) {
      throw new RecursoNoEncontrado('activo', id);
    }
    return activo;
  }

  private async editable(
    trx: Transaccion,
    acceso: ContextoAcceso,
    id: string,
    version: number,
  ): Promise<Activo> {
    const activo = await this.visible(trx, acceso, id, true);
    if (activo.version !== version) throw new ConflictoVersion();
    return activo;
  }

  private async vistas(
    trx: Transaccion,
    acceso: ContextoAcceso,
    activos: Activo[],
  ): Promise<VistaActivo[]> {
    if (activos.length === 0) return [];
    const personas = await this.directorio.integrantes(trx);
    const edita = acceso.efectivos.permisos.has('inventario.editar');
    return activos.map(({ responsableId, ...activo }) => ({
      ...activo,
      responsable: responsableId
        ? { id: responsableId, nombre: personas.get(responsableId)?.nombre ?? '' }
        : null,
      acciones: edita
        ? ACCIONES_ACTIVO.filter((a) => destino(activo.estado, a, responsableId !== null))
        : [],
    }));
  }

  private async guardar(trx: Transaccion, acceso: ContextoAcceso, activo: Activo): Promise<void> {
    const resultado = await this.repositorio.actualizar(
      trx,
      activo,
      acceso.usuarioId,
      this.reloj.ahora(),
    );
    if (resultado === 'duplicado') throw codigoRepetido();
  }

  private anotar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    activo: Activo,
    accion: string,
    comentario: string,
  ): Promise<void> {
    return this.repositorio.anotar(trx, acceso.empresaId, activo.id, {
      accion,
      estado: activo.estado,
      responsableId: activo.responsableId,
      comentario,
      usuarioId: acceso.usuarioId,
      fecha: this.reloj.ahora(),
    });
  }

  private auditar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    accion: Accion,
    id: string,
    origen: OrigenPeticion,
    cambios?: Cambio[],
  ): Promise<void> {
    return this.auditoria.registrar(
      trx,
      acceso.empresaId,
      {
        usuarioId: acceso.usuarioId,
        accion,
        entidad: 'activo',
        entidadId: id,
        resultado: 'exito',
        cambios,
      },
      origen,
    );
  }
}

const codigoRepetido = () =>
  new Conflicto('CODIGO_DUPLICADO', 'Ya existe un activo con ese código.', 'codigo');
