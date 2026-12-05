/** HU-073: acceso y supresión de los datos personales de un usuario. */
import { Injectable } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { Conflicto, ErrorValidacion, RecursoNoEncontrado } from '../../../shared/errores';
import { type Celda, csv, xlsx } from '../../../shared/hojas';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import type { ContextoAcceso } from '../../accesos';
import { type Accion, AuditoriaService, type Detalle } from '../../auditoria';
import { CorreoService } from '../../correo';
import { RepositorioEmpresas } from '../../empresas';
import { type Formato, MAXIMO_EXPORTACION } from '../../exportaciones';
import {
  DirectorioService,
  ProcesosDeOrganizacion,
  type SeccionDatos,
  type Usuario,
  UsuariosService,
} from '../../organizacion';

@Injectable()
export class DatosPersonalesService {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly usuarios: UsuariosService,
    private readonly directorio: DirectorioService,
    private readonly procesos: ProcesosDeOrganizacion,
    private readonly empresas: RepositorioEmpresas,
    private readonly correo: CorreoService,
    private readonly auditoria: AuditoriaService,
  ) {}

  /** CA1: un archivo legible con lo que la plataforma guarda sobre la persona. */
  exportar(
    acceso: ContextoAcceso,
    usuarioId: string,
    formato: Formato,
    origen: OrigenPeticion,
  ): Promise<Buffer> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const usuario = await this.usuario(trx, usuarioId);
      const secciones = [
        await this.cuenta(trx, usuario),
        await this.actividad(trx, acceso.empresaId, usuarioId),
        ...(await this.procesos.seccionesDe(trx, usuarioId)),
      ];
      await this.auditar(trx, acceso, 'datos_personales.exportacion', usuarioId, origen, {
        formato,
      });
      const hoja = secciones.flatMap((s): Celda[][] => [[s.titulo], ...s.filas, []]);
      return formato === 'csv' ? csv(hoja) : xlsx(hoja, 'Datos personales');
    });
  }

  /** CA2: doble confirmación; anonimiza sin romper referencias (D-19, D-21). */
  suprimir(
    acceso: ContextoAcceso,
    usuarioId: string,
    confirmacion: { correo: string; irreversible: boolean },
    origen: OrigenPeticion,
  ): Promise<void> {
    return this.db.enEmpresa(acceso.empresaId, async (trx) => {
      const usuario = await this.usuario(trx, usuarioId);
      if (usuarioId === acceso.usuarioId) {
        throw new Conflicto('ACCION_SOBRE_SI_MISMO', 'No puede suprimir sus propios datos.');
      }
      if (!confirmacion.irreversible) {
        throw new ErrorValidacion('Confirme que la supresión no se deshace.', 'irreversible');
      }
      if (confirmacion.correo.toLowerCase() !== usuario.correo.toLowerCase()) {
        throw new ErrorValidacion('Escriba el correo del usuario para confirmar.', 'correo');
      }
      const { correo } = await this.usuarios.anonimizar(trx, usuarioId);
      await this.correo.anonimizar(trx, correo);
      await this.auditoria.anonimizar(trx, usuarioId);
      await this.auditar(trx, acceso, 'datos_personales.anonimizacion', usuarioId, origen);
    });
  }

  private async usuario(trx: Transaccion, id: string): Promise<Usuario> {
    const [usuario] = await this.usuarios.vistas(trx, [id]);
    if (!usuario) throw new RecursoNoEncontrado('usuario', id);
    return usuario;
  }

  private async cuenta(trx: Transaccion, usuario: Usuario): Promise<SeccionDatos> {
    const areas = await this.directorio.nombresDeAreas(trx);
    return {
      titulo: 'Cuenta',
      filas: [
        ['Dato', 'Valor'],
        ['Identificador', usuario.id],
        ['Nombres', usuario.nombres],
        ['Apellidos', usuario.apellidos],
        ['Correo', usuario.correo],
        ['Estado', usuario.estado],
        ['Área', usuario.areaId ? (areas.get(usuario.areaId) ?? null) : null],
        ['Roles', usuario.roles.map((r) => r.nombre).join(', ')],
        ['Segundo factor', usuario.mfaActivo ? 'Activo' : 'No configurado'],
        ['Generado', this.reloj.ahora().toISOString()],
      ],
    };
  }

  private async actividad(
    trx: Transaccion,
    empresaId: string,
    usuarioId: string,
  ): Promise<SeccionDatos> {
    const empresa = await this.empresas.detalle(trx, empresaId);
    const eventos = await this.auditoria.consultar(
      trx,
      { zonaHoraria: empresa?.zonaHoraria ?? 'UTC', usuarioId },
      MAXIMO_EXPORTACION,
      0,
    );
    return {
      titulo: 'Actividad registrada (la más reciente primero)',
      filas: [
        ['Fecha', 'Acción', 'Entidad', 'Resultado', 'IP'],
        ...eventos.map((e) => [e.fecha.toISOString(), e.accion, e.entidad, e.resultado, e.ip]),
      ],
    };
  }

  private auditar(
    trx: Transaccion,
    acceso: ContextoAcceso,
    accion: Accion,
    id: string,
    origen: OrigenPeticion,
    detalle?: Detalle,
  ): Promise<void> {
    return this.auditoria.registrar(
      trx,
      acceso.empresaId,
      {
        usuarioId: acceso.usuarioId,
        accion,
        entidad: 'usuario',
        entidadId: id,
        resultado: 'exito',
        detalle,
      },
      origen,
    );
  }
}
