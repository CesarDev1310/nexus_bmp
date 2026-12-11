/**
 * HU-044: consultas en lenguaje natural sobre datos reales y autorizados, y HU-045 CA1: resúmenes.
 *
 * El orden es el que protege los datos: primero se decide qué puede ver la persona (cada fuente
 * aplica los permisos de su módulo), luego se arma el contexto y solo entonces se llama al
 * proveedor. Este servicio no importa ningún módulo operativo: no tiene cómo escribir (CA3).
 */
import { Inject, Injectable } from '@nestjs/common';
import { TenantDb } from '../../../shared/base-de-datos';
import { CONFIGURACION, type Configuracion } from '../../../shared/configuracion';
import {
  AccesoDenegado,
  Conflicto,
  ErrorApi,
  ErrorValidacion,
  RecursoNoEncontrado,
} from '../../../shared/errores';
import { type Fragmento, FuentesIA, type TipoFuente } from '../../../shared/ia';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Registro } from '../../../shared/registro';
import { Reloj } from '../../../shared/reloj';
import type { ContextoAcceso } from '../../accesos';
import { AuditoriaService } from '../../auditoria';
import type { Modulo } from '../../empresas';
import {
  elegirFragmentos,
  MAXIMO_PREGUNTA,
  MINIMO_PREGUNTA,
  palabrasClave,
} from '../domain/consulta';
import {
  MENSAJE_SIN_INFORMACION,
  numerar,
  type PeticionIA,
  type SalidaIA,
  validar,
} from '../domain/prompt';
import { InteraccionesService, type NuevaInteraccion } from './interacciones.service';
import { FalloDelModelo, ProveedorIA } from './proveedor-ia';
import { type FuenteRegistrada, RepositorioIA, type TipoInteraccion } from './repositorio-ia';

const HORA_MS = 3_600_000;
/** Registros que pide cada fuente: el tope total lo pone `elegirFragmentos`. */
const POR_FUENTE = 5;
const TOKENS_RESPUESTA = 700;

export interface EstadoAsistente {
  habilitado: boolean;
  /** Hay un proveedor configurado. */
  disponible: boolean;
  proveedor: string;
  modelo: string;
  /** No es un modelo real: las respuestas son de demostración. */
  demostracion: boolean;
  consultasPorHora: number;
  consultasRestantes: number;
}

export interface FuenteCitada {
  n: number;
  tipo: TipoFuente;
  id: string;
  titulo: string;
  enlace: string;
}

export interface RespuestaAsistente {
  id: string;
  respuesta: string;
  /** `sin_informacion`: no hubo registros autorizados que respondan (CA2). */
  resultado: 'respondida' | 'sin_informacion';
  fuentes: FuenteCitada[];
}

export type ObjetoResumen =
  | { tipo: Exclude<TipoFuente, 'reporte'>; id: string }
  | {
      tipo: 'reporte';
      id: string;
    };

@Injectable()
export class AsistenteService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioIA,
    private readonly proveedor: ProveedorIA,
    private readonly fuentes: FuentesIA,
    private readonly interacciones: InteraccionesService,
    private readonly auditoria: AuditoriaService,
    private readonly registro: Registro,
    @Inject(CONFIGURACION) private readonly configuracion: Configuracion,
  ) {}

  estado(acceso: ContextoAcceso): Promise<EstadoAsistente> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const { habilitado } = await this.repositorio.configuracion(trx);
      const usado = await this.repositorio.usoDesde(
        trx,
        acceso.usuarioId,
        new Date(this.reloj.ahora().getTime() - HORA_MS),
      );
      const limite = this.configuracion.ia.consultasPorHora;
      return {
        habilitado,
        disponible: this.proveedor.disponible,
        proveedor: this.proveedor.nombre,
        modelo: this.proveedor.modelo,
        demostracion: this.proveedor.demostracion,
        consultasPorHora: limite,
        consultasRestantes: Math.max(0, limite - usado),
      };
    });
  }

  /** Quien administra la empresa decide si sus datos pueden llegar al proveedor. */
  configurar(acceso: ContextoAcceso, habilitado: boolean, origen: OrigenPeticion): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const antes = (await this.repositorio.configuracion(trx)).habilitado;
      await this.repositorio.guardarConfiguracion(
        trx,
        acceso.empresaId,
        habilitado,
        acceso.usuarioId,
        this.reloj.ahora(),
      );
      await this.auditoria.registrar(
        trx,
        acceso.empresaId,
        {
          usuarioId: acceso.usuarioId,
          accion: 'ia.configuracion',
          entidad: 'empresa',
          entidadId: acceso.empresaId,
          resultado: 'exito',
          detalle: { antes, despues: habilitado, proveedor: this.proveedor.id },
        },
        origen,
      );
    });
  }

  async consultar(
    acceso: ContextoAcceso,
    pregunta: string,
    origen: OrigenPeticion,
  ): Promise<RespuestaAsistente> {
    const texto = pregunta.trim();
    if (texto.length < MINIMO_PREGUNTA || texto.length > MAXIMO_PREGUNTA) {
      throw new ErrorValidacion(
        `Escriba una pregunta de ${MINIMO_PREGUNTA} a ${MAXIMO_PREGUNTA} caracteres.`,
        'pregunta',
      );
    }
    await this.exigirUso(acceso);

    const palabras = palabrasClave(texto);
    const encontrados = palabras.length > 0 ? await this.buscar(acceso, palabras) : [];
    const elegidos = elegirFragmentos(encontrados, palabras);
    if (elegidos.length === 0) {
      // CA2: sin registros autorizados no se pregunta al modelo ni se inventa una respuesta.
      return this.sinInformacion(acceso, 'consulta', texto, [], origen);
    }
    return this.preguntar(
      acceso,
      'consulta',
      texto,
      {
        tarea: 'responder',
        pedido: texto,
        fragmentos: numerar(elegidos),
        maximoTokens: TOKENS_RESPUESTA,
      },
      elegidos,
      origen,
    );
  }

  /** HU-045 CA1: resume algo que la persona ya puede ver, con enlace a su fuente. */
  async resumir(
    acceso: ContextoAcceso,
    objeto: ObjetoResumen,
    origen: OrigenPeticion,
  ): Promise<RespuestaAsistente> {
    await this.exigirUso(acceso);
    const fragmento = await this.leer(acceso, objeto);
    const pedido = `Resumen de ${fragmento.titulo}`;
    return this.preguntar(
      acceso,
      'resumen',
      pedido,
      {
        tarea: 'resumir',
        pedido,
        fragmentos: numerar([fragmento]),
        maximoTokens: TOKENS_RESPUESTA,
      },
      [fragmento],
      origen,
    );
  }

  private async preguntar(
    acceso: ContextoAcceso,
    tipo: TipoInteraccion,
    pedido: string,
    peticion: PeticionIA,
    fragmentos: Fragmento[],
    origen: OrigenPeticion,
  ): Promise<RespuestaAsistente> {
    let salida: SalidaIA;
    try {
      salida = await this.proveedor.responder(peticion);
    } catch (error) {
      const codigo = error instanceof FalloDelModelo ? error.codigo : 'ERROR_INESPERADO';
      this.registro.escribir('aviso', 'El proveedor de IA no respondió', {
        proveedor: this.proveedor.id,
        codigo,
      });
      await this.guardar(acceso, origen, {
        usuarioId: acceso.usuarioId,
        tipo,
        consulta: pedido,
        respuesta: `El asistente no pudo responder (${codigo}).`,
        fuentes: registrables(fragmentos, []),
        resultado: 'error',
        proveedor: this.proveedor.id,
        modelo: this.proveedor.modelo,
        tokensEntrada: 0,
        tokensSalida: 0,
      });
      throw new ErrorApi(
        502,
        'ASISTENTE_NO_RESPONDE',
        'El asistente no pudo responder ahora. Intente de nuevo en unos minutos.',
      );
    }

    const veredicto = validar(salida, fragmentos.length);
    const resultado = veredicto.respondida ? 'respondida' : 'sin_informacion';
    const id = await this.guardar(acceso, origen, {
      usuarioId: acceso.usuarioId,
      tipo,
      consulta: pedido,
      respuesta: veredicto.texto,
      fuentes: registrables(fragmentos, veredicto.citas),
      resultado,
      proveedor: this.proveedor.id,
      modelo: salida.modelo,
      tokensEntrada: salida.tokensEntrada,
      tokensSalida: salida.tokensSalida,
    });
    return {
      id,
      respuesta: veredicto.texto,
      resultado,
      fuentes: veredicto.citas.map((n) => ({ n, ...citable(fragmentos[n - 1]) })),
    };
  }

  private async sinInformacion(
    acceso: ContextoAcceso,
    tipo: TipoInteraccion,
    consulta: string,
    fragmentos: Fragmento[],
    origen: OrigenPeticion,
  ): Promise<RespuestaAsistente> {
    const id = await this.guardar(acceso, origen, {
      usuarioId: acceso.usuarioId,
      tipo,
      consulta,
      respuesta: MENSAJE_SIN_INFORMACION,
      fuentes: registrables(fragmentos, []),
      resultado: 'sin_informacion',
      proveedor: this.proveedor.id,
      modelo: this.proveedor.modelo,
      tokensEntrada: 0,
      tokensSalida: 0,
    });
    return { id, respuesta: MENSAJE_SIN_INFORMACION, resultado: 'sin_informacion', fuentes: [] };
  }

  private guardar(
    acceso: ContextoAcceso,
    origen: OrigenPeticion,
    datos: NuevaInteraccion,
  ): Promise<string> {
    return this.db.enEmpresa(acceso.empresaId, (trx) =>
      this.interacciones.registrar(trx, acceso.empresaId, datos, origen),
    );
  }

  /** Habilitado, con proveedor y dentro del límite por hora. */
  private async exigirUso(acceso: ContextoAcceso): Promise<void> {
    const estado = await this.estado(acceso);
    if (!estado.habilitado) {
      throw new Conflicto(
        'ASISTENTE_DESHABILITADO',
        'El asistente no está habilitado en su empresa. Pida a quien la administra que lo active.',
      );
    }
    if (!estado.disponible) {
      throw new Conflicto(
        'ASISTENTE_NO_DISPONIBLE',
        'No hay un proveedor de IA configurado. Intente más tarde.',
      );
    }
    if (estado.consultasRestantes === 0) {
      throw new ErrorApi(
        429,
        'LIMITE_CONSULTAS_IA',
        `Alcanzó el límite de ${estado.consultasPorHora} consultas por hora.`,
      );
    }
  }

  /** Fuentes de los módulos que la persona usa; cada una aplica sus propios permisos. */
  private fuentesPermitidas(acceso: ContextoAcceso) {
    return this.fuentes
      .todas<ContextoAcceso>()
      .filter(
        (f) =>
          acceso.modulos.includes(f.modulo as Modulo) &&
          acceso.efectivos.permisos.has(`${f.modulo}.consultar`),
      );
  }

  private async buscar(acceso: ContextoAcceso, palabras: string[]): Promise<Fragmento[]> {
    const grupos = await Promise.all(
      this.fuentesPermitidas(acceso).map((fuente) =>
        fuente.buscar(acceso, palabras, POR_FUENTE).catch((error: unknown) => {
          // Una fuente caída no impide responder con las demás.
          this.registro.escribir('aviso', 'Falló una fuente del asistente', {
            fuente: fuente.tipo,
            tipo: error instanceof Error ? error.name : typeof error,
          });
          return [] as Fragmento[];
        }),
      ),
    );
    return grupos.flat();
  }

  private async leer(acceso: ContextoAcceso, objeto: ObjetoResumen): Promise<Fragmento> {
    if (objeto.tipo === 'reporte') {
      const fuente = this.fuentesPermitidas(acceso).find(
        (f) => f.modulo === objeto.id && f.reporte !== undefined,
      );
      if (!fuente?.reporte) throw new AccesoDenegado('reportes', objeto.id);
      const reporte = await fuente.reporte(acceso);
      if (!reporte) throw new RecursoNoEncontrado('reporte', objeto.id);
      return reporte;
    }
    const fuente = this.fuentesPermitidas(acceso).find((f) => f.tipo === objeto.tipo);
    if (!fuente) throw new AccesoDenegado(objeto.tipo);
    // Nulo es "no existe" o "no lo puede ver": se responde igual (D-09).
    const fragmento = await fuente.leer(acceso, objeto.id);
    if (!fragmento) throw new RecursoNoEncontrado(objeto.tipo, objeto.id);
    return fragmento;
  }
}

const citable = (f: Fragmento): Omit<FuenteCitada, 'n'> => ({
  tipo: f.tipo,
  id: f.id,
  titulo: f.titulo,
  enlace: f.enlace,
});

/** CA1 de HU-072: todo lo que se envió, marcando lo citado. */
const registrables = (fragmentos: Fragmento[], citas: number[]): FuenteRegistrada[] =>
  fragmentos.map((f, i) => ({ ...citable(f), citada: citas.includes(i + 1) }));
