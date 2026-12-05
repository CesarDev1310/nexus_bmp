import { Injectable } from '@nestjs/common';
import { TenantDb, type Transaccion } from '../../../shared/base-de-datos';
import { DemasiadasPeticiones } from '../../../shared/errores';
import type { OrigenPeticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import { AuditoriaService } from '../../auditoria';
import { Avisos, type Destinatario } from './avisos';
import { RepositorioIdentidad } from './puertos';

/** Límites de la sección 2.2 y bloqueo por intentos fallidos (D-08). */
@Injectable()
export class Intentos {
  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioIdentidad,
    private readonly auditoria: AuditoriaService,
    private readonly avisos: Avisos,
  ) {}

  async consumirCupo(clave: string, limite: number): Promise<void> {
    const permitido = await this.db.sinEmpresa((trx) =>
      this.repositorio.consumirCupo(trx, clave, this.reloj.ahora(), limite),
    );
    if (!permitido) throw new DemasiadasPeticiones();
  }

  /** Cuenta un fallo; si activa el bloqueo, lo audita y avisa al titular (HU-001 CA3). */
  async fallo(trx: Transaccion, cuenta: Destinatario, origen: OrigenPeticion): Promise<void> {
    const ahora = this.reloj.ahora();
    const bloqueada = await this.repositorio.registrarFallo(trx, cuenta.usuarioId, ahora);
    if (!bloqueada) return;
    await this.auditoria.registrar(
      trx,
      cuenta.empresaId,
      {
        usuarioId: cuenta.usuarioId,
        accion: 'cuenta.bloqueo',
        entidad: 'usuario',
        entidadId: cuenta.usuarioId,
        resultado: 'exito',
      },
      origen,
    );
    await this.avisos.bloqueo(trx, cuenta, ahora);
  }
}
