import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { Transaccion } from '../../../shared/base-de-datos';
import { RepositorioAlertas } from '../application/repositorio-alertas';

@Injectable()
export class RepositorioAlertasKysely extends RepositorioAlertas {
  async insertar(trx: Transaccion, tipo: string, detalle: string, fecha: Date): Promise<void> {
    await sql`insert into operacion.alerta (tipo, detalle, fecha)
              values (${tipo}, ${detalle}, ${fecha})`.execute(trx);
  }
}
