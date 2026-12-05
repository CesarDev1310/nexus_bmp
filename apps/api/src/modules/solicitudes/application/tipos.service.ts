/** HU-017, HU-019 y HU-060: tipos de solicitud, sus formularios y flujos versionados. */
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import {
  AccesoDenegado,
  Conflicto,
  ConflictoVersion,
  ErrorValidacion,
  RecursoNoEncontrado,
} from '../../../shared/errores';
import {
  type ConsultaPaginada,
  desplazamiento,
  type Pagina,
  pagina,
} from '../../../shared/paginacion';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import { AccesosService, type ContextoAcceso } from '../../accesos';
import { type Accion, AuditoriaService, type Cambio, diferencias } from '../../auditoria';
import { RepositorioEmpresas } from '../../empresas';
import { DirectorioService } from '../../organizacion';
import { importeEnBase } from '../../../shared/dinero';
import { definicionInvalida } from '../domain/campos';
import { FORMULARIO_COMPRA, NOMBRE_COMPRA } from '../domain/formulario-compra';
import { FORMULARIO_GASTO, NOMBRE_GASTO } from '../domain/formulario-gasto';
import {
  type DefinicionEtapa,
  elegirRuta,
  etapaInvalida,
  etapasDeRuta,
  type Flujo,
  MAXIMO_ETAPAS,
  type Origen,
  type Ruta,
  rutasInvalidas,
} from '../domain/flujo';
import { FORMULARIO_RENDICION, NOMBRE_RENDICION } from '../domain/formulario-rendicion';
import { estable, type Formulario, type Sistema, type TipoSolicitud } from '../domain/solicitud';
import { EtapasService } from './etapas.service';
import { type CambiosTipo, RepositorioTipos } from './repositorios';

export interface VistaTipo extends Formulario {
  id: string;
  nombre: string;
  activo: boolean;
  version: number;
  versionFormulario: number;
  conFlujo: boolean;
  sistema: Sistema | null;
  /** Solo para quien configura: la ruta por defecto y las condicionales. */
  etapas: DefinicionEtapa[] | null;
  rutas: Ruta[] | null;
}

export interface DatosSimulacion extends Flujo {
  solicitanteId: string;
  importe?: string;
  moneda?: string;
  tipoCambio?: string;
}

export interface Simulacion {
  /** Nulo: se aplica la ruta por defecto. */
  ruta: string | null;
  importeBase: string | null;
  monedaBase: string;
  etapas: {
    numero: number;
    aprobadores: { id: string; nombre: string }[];
    origen: Origen;
    plazoHoras: number | null;
    plazoDias: number | null;
  }[];
}

export interface DatosTipo extends Formulario {
  nombre: string;
  activo: boolean;
}

/** Para la auditoría: el flujo como texto comparable. */
const textos = (flujo: Flujo | null) => ({
  etapas: flujo?.etapas.map(estable),
  rutas: flujo?.rutas.map(estable),
});

const nombreEnUso = () =>
  new Conflicto('NOMBRE_EN_USO', 'Ya existe un tipo con ese nombre.', 'nombre');

const configura = (acceso: ContextoAcceso): boolean =>
  acceso.efectivos.permisos.has('configuracion.consultar');

const DE_SISTEMA = {
  compra: { modulo: 'compras', nombre: NOMBRE_COMPRA, formulario: FORMULARIO_COMPRA },
  gasto: { modulo: 'gastos', nombre: NOMBRE_GASTO, formulario: FORMULARIO_GASTO },
  rendicion: { modulo: 'gastos', nombre: NOMBRE_RENDICION, formulario: FORMULARIO_RENDICION },
} as const;

/** Un tipo del sistema pide su módulo y, para quien no configura, permiso para registrar en él. */
const disponible = (acceso: ContextoAcceso, tipo: TipoSolicitud): boolean => {
  if (!tipo.sistema) return true;
  const { modulo } = DE_SISTEMA[tipo.sistema];
  return (
    acceso.modulos.includes(modulo) &&
    (configura(acceso) || acceso.efectivos.permisos.has(`${modulo}.crear`))
  );
};

@Injectable()
export class TiposService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioTipos,
    private readonly accesos: AccesosService,
    private readonly auditoria: AuditoriaService,
    private readonly directorio: DirectorioService,
    private readonly empresas: RepositorioEmpresas,
    private readonly etapas: EtapasService,
  ) {}

  /** Quien no configura solo ve los activos: son los que admiten solicitudes. */
  listar(acceso: ContextoAcceso, consulta: ConsultaPaginada): Promise<Pagina<VistaTipo>> {
    this.exigirModulo(acceso);
    const texto = consulta.buscar?.toLocaleLowerCase('es');
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      await this.asegurarSistemas(trx, acceso);
      const visibles = (await this.repositorio.listar(trx)).filter(
        (t) =>
          disponible(acceso, t) &&
          (configura(acceso) || t.activo) &&
          (!texto || t.nombre.toLocaleLowerCase('es').includes(texto)),
      );
      const inicio = desplazamiento(consulta);
      const vistas: VistaTipo[] = [];
      for (const tipo of visibles.slice(inicio, inicio + consulta.tamano)) {
        vistas.push(await this.vista(trx, acceso, tipo));
      }
      return pagina(vistas, visibles.length, consulta);
    });
  }

  detalle(acceso: ContextoAcceso, id: string): Promise<VistaTipo> {
    this.exigirModulo(acceso);
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const tipo = await this.buscar(trx, id);
      if (!disponible(acceso, tipo) || (!tipo.activo && !configura(acceso))) {
        throw new RecursoNoEncontrado('tipo_solicitud', id);
      }
      return this.vista(trx, acceso, tipo);
    });
  }

  crear(acceso: ContextoAcceso, datos: DatosTipo, origen: OrigenPeticion): Promise<string> {
    this.exigirModulo(acceso);
    const formulario = this.formulario(datos);
    const id = randomUUID();
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const ahora = this.reloj.ahora();
      const { empresaId, usuarioId } = acceso;
      if (!(await this.repositorio.insertar(trx, empresaId, id, datos.nombre, usuarioId, ahora))) {
        throw nombreEnUso();
      }
      await this.repositorio.insertarFormulario(
        trx,
        empresaId,
        id,
        1,
        formulario,
        usuarioId,
        ahora,
      );
      if (!datos.activo) await this.cambiar(trx, acceso, id, 1, { activo: false });
      await this.auditar(trx, acceso, 'tipo_solicitud.creacion', id, origen);
      return id;
    });
  }

  /** CA4: cambiar el formulario crea una versión nueva; lo enviado conserva la suya. */
  editar(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    datos: DatosTipo,
    origen: OrigenPeticion,
  ): Promise<void> {
    this.exigirModulo(acceso);
    const formulario = this.formulario(datos);
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const tipo = await this.buscar(trx, id, true);
      if (tipo.sistema) {
        throw new Conflicto(
          'TIPO_DE_SISTEMA',
          'El formulario es de la plataforma: solo se configura su flujo.',
        );
      }
      const actual = await this.repositorio.formulario(trx, id, tipo.versionActual);
      const nuevaVersion = estable(actual) !== estable(formulario);
      const numero = nuevaVersion ? tipo.versionActual + 1 : tipo.versionActual;
      await this.cambiar(trx, acceso, id, version, {
        nombre: datos.nombre,
        activo: datos.activo,
        versionActual: numero,
      });
      if (nuevaVersion) {
        await this.repositorio.insertarFormulario(
          trx,
          acceso.empresaId,
          id,
          numero,
          formulario,
          acceso.usuarioId,
          this.reloj.ahora(),
        );
      }
      await this.auditar(
        trx,
        acceso,
        'tipo_solicitud.modificacion',
        id,
        origen,
        diferencias(
          { nombre: tipo.nombre, activo: tipo.activo, formulario: actual },
          { nombre: datos.nombre, activo: datos.activo, formulario },
          ['nombre', 'activo', 'formulario'],
        ),
      );
    });
  }

  /** HU-019 CA3: se valida al activar y cada activación es una versión del flujo. */
  activarFlujo(
    acceso: ContextoAcceso,
    id: string,
    version: number,
    flujo: Flujo,
    origen: OrigenPeticion,
  ): Promise<void> {
    this.exigirModulo(acceso);
    const limpio = this.limpio(flujo);
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const tipo = await this.buscar(trx, id, true);
      await this.exigirFlujo(trx, limpio);
      const anteriores = tipo.flujoActual
        ? await this.repositorio.flujo(trx, id, tipo.flujoActual)
        : null;
      const numero = (tipo.flujoActual ?? 0) + 1;
      await this.cambiar(trx, acceso, id, version, { flujoActual: numero });
      await this.repositorio.insertarFlujo(
        trx,
        acceso.empresaId,
        id,
        numero,
        limpio,
        acceso.usuarioId,
        this.reloj.ahora(),
      );
      await this.auditar(
        trx,
        acceso,
        'flujo.activacion',
        id,
        origen,
        diferencias(textos(anteriores), textos(limpio), ['etapas', 'rutas']),
      );
    });
  }

  /** HU-060 CA5: qué ruta y qué aprobadores tocarían, sin activar nada. */
  simular(acceso: ContextoAcceso, id: string, datos: DatosSimulacion): Promise<Simulacion> {
    this.exigirModulo(acceso);
    const flujo = this.limpio(datos);
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      await this.buscar(trx, id);
      await this.exigirFlujo(trx, flujo);
      const personas = await this.directorio.integrantes(trx);
      const solicitante = personas.get(datos.solicitanteId);
      if (!solicitante) {
        throw new ErrorValidacion('Elija quién haría la solicitud.', 'solicitanteId');
      }
      const empresa = await this.empresas.detalle(trx, acceso.empresaId);
      const monedaBase = empresa?.moneda ?? 'PEN';
      const moneda = datos.moneda || monedaBase;
      if (datos.importe && moneda !== monedaBase && !datos.tipoCambio) {
        throw new ErrorValidacion('Indique el tipo de cambio.', 'tipoCambio');
      }
      const importeBase = importeEnBase(
        datos.importe || null,
        moneda,
        datos.tipoCambio || null,
        monedaBase,
      );
      const indice = elegirRuta(flujo.rutas, {
        areaId: solicitante.areaId,
        importe: importeBase,
      });
      const ficticia = {
        id: randomUUID(),
        solicitanteId: datos.solicitanteId,
        areaId: solicitante.areaId,
      };
      const etapas: Simulacion['etapas'] = [];
      for (const [i, definicion] of etapasDeRuta(flujo, indice).entries()) {
        const { aprobadores, origen } = await this.etapas.resolver(
          trx,
          acceso.empresaId,
          ficticia,
          definicion,
          1,
          i + 1,
        );
        etapas.push({
          numero: i + 1,
          aprobadores: aprobadores.map((a) => ({ id: a, nombre: personas.get(a)?.nombre ?? '' })),
          origen,
          plazoHoras: definicion.plazoHoras ?? null,
          plazoDias: definicion.plazoDias ?? null,
        });
      }
      return {
        ruta: indice === null ? null : flujo.rutas[indice].nombre,
        importeBase,
        monedaBase,
        etapas,
      };
    });
  }

  /** Lo que se puede comprobar sin consultar la base. */
  private limpio({ etapas, rutas }: Flujo): Flujo {
    const limpiar = (lista: DefinicionEtapa[], campo: string, quien: string) => {
      if (lista.length < 1 || lista.length > MAXIMO_ETAPAS) {
        throw new ErrorValidacion(`${quien}: de 1 a ${MAXIMO_ETAPAS} etapas.`, campo);
      }
      return lista.map((etapa) => {
        const problema = etapaInvalida(etapa);
        if (problema) throw new ErrorValidacion(problema, campo);
        return {
          tipo: etapa.tipo,
          usuarioId: etapa.tipo === 'usuario' ? etapa.usuarioId : null,
          rolId: etapa.tipo === 'rol' ? etapa.rolId : null,
          ambito: etapa.tipo === 'rol' ? etapa.ambito : null,
          plazoHoras: etapa.plazoHoras ?? null,
          plazoDias: etapa.plazoDias ?? null,
        };
      });
    };
    const limpias = rutas.map((ruta) => ({
      nombre: ruta.nombre,
      areaIds: [...new Set(ruta.areaIds)],
      importeDesde: ruta.importeDesde || null,
      importeHasta: ruta.importeHasta || null,
      etapas: limpiar(ruta.etapas, 'rutas', `Ruta "${ruta.nombre}"`),
    }));
    const problema = rutasInvalidas(limpias);
    if (problema) throw new ErrorValidacion(problema, 'rutas');
    return { etapas: limpiar(etapas, 'etapas', 'Ruta por defecto'), rutas: limpias };
  }

  private async exigirFlujo(trx: Transaccion, { etapas, rutas }: Flujo): Promise<void> {
    const areas = await this.directorio.nombresDeAreas(trx);
    if (rutas.some((r) => r.areaIds.some((a) => !areas.has(a)))) {
      throw new ErrorValidacion('El área de una ruta no existe.', 'rutas');
    }
    for (const etapa of [...etapas, ...rutas.flatMap((r) => r.etapas)]) {
      await this.exigirAprobadores(trx, etapa);
    }
  }

  private async exigirAprobadores(trx: Transaccion, etapa: DefinicionEtapa): Promise<void> {
    if (etapa.tipo === 'usuario') {
      if (!(await this.accesos.esElegible(trx, etapa.usuarioId as string))) {
        throw new ErrorValidacion(
          'El aprobador debe ser un usuario activo que no sea solo Auditor.',
          'etapas',
        );
      }
      return;
    }
    if (etapa.tipo !== 'rol') return;
    const rol = await this.accesos.rol(trx, etapa.rolId as string);
    if (!rol?.permisos.some((p) => p.modulo === 'solicitudes' && p.operacion === 'aprobar')) {
      throw new ErrorValidacion('El rol no tiene permiso para aprobar solicitudes.', 'etapas');
    }
    const conRol = await this.accesos.usuariosConRol(trx, rol.id);
    if ((await this.accesos.elegibles(trx, conRol)).size === 0) {
      throw new ErrorValidacion(`Ningún usuario activo tiene el rol ${rol.nombre}.`, 'etapas');
    }
  }

  private formulario(datos: DatosTipo): Formulario {
    const formulario = { campos: datos.campos, adjuntos: datos.adjuntos };
    const problema = definicionInvalida(formulario.campos, formulario.adjuntos);
    if (problema) throw new ErrorValidacion(problema.mensaje, problema.campo);
    return formulario;
  }

  private async vista(
    trx: Transaccion,
    acceso: ContextoAcceso,
    tipo: TipoSolicitud,
  ): Promise<VistaTipo> {
    const formulario = await this.repositorio.formulario(trx, tipo.id, tipo.versionActual);
    const flujo =
      configura(acceso) && tipo.flujoActual !== null
        ? await this.repositorio.flujo(trx, tipo.id, tipo.flujoActual)
        : null;
    return {
      ...formulario,
      id: tipo.id,
      nombre: tipo.nombre,
      activo: tipo.activo,
      version: tipo.version,
      versionFormulario: tipo.versionActual,
      conFlujo: tipo.flujoActual !== null,
      sistema: tipo.sistema,
      etapas: flujo?.etapas ?? null,
      rutas: flujo?.rutas ?? null,
    };
  }

  /** Con su módulo habilitado, la empresa tiene el tipo de la plataforma (HU-024 y HU-031). */
  private async asegurarSistemas(trx: Transaccion, acceso: ContextoAcceso): Promise<void> {
    const habilitados = (['compra', 'gasto', 'rendicion'] as const).filter((s) =>
      acceso.modulos.includes(DE_SISTEMA[s].modulo),
    );
    if (habilitados.length === 0) return;
    const tipos = await this.repositorio.listar(trx);
    const { empresaId, usuarioId } = acceso;
    for (const sistema of habilitados) {
      if (tipos.some((t) => t.sistema === sistema)) continue;
      const { nombre, formulario } = DE_SISTEMA[sistema];
      const id = randomUUID();
      const ahora = this.reloj.ahora();
      const enUso = tipos.some((t) => t.nombre === nombre);
      const nuevo = await this.repositorio.insertarSistema(
        trx,
        empresaId,
        id,
        sistema,
        enUso ? `${nombre} (plataforma)` : nombre,
        ahora,
      );
      if (!nuevo) continue;
      await this.repositorio.insertarFormulario(
        trx,
        empresaId,
        id,
        1,
        formulario,
        usuarioId,
        ahora,
      );
    }
  }

  private async buscar(trx: Transaccion, id: string, bloquear = false): Promise<TipoSolicitud> {
    const tipo = await this.repositorio.buscar(trx, id, bloquear);
    if (!tipo) throw new RecursoNoEncontrado('tipo_solicitud', id);
    return tipo;
  }

  private async cambiar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    id: string,
    version: number,
    cambios: CambiosTipo,
  ): Promise<void> {
    const resultado = await this.repositorio.actualizar(
      trx,
      id,
      version,
      cambios,
      acceso.usuarioId,
      this.reloj.ahora(),
    );
    if (resultado === 'version') throw new ConflictoVersion();
    if (resultado === 'duplicado') throw nombreEnUso();
  }

  private exigirModulo(acceso: ContextoAcceso): void {
    if (!acceso.modulos.includes('solicitudes')) throw new AccesoDenegado('solicitudes');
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
        entidad: 'tipo_solicitud',
        entidadId: id,
        resultado: 'exito',
        cambios,
      },
      origen,
    );
  }
}
