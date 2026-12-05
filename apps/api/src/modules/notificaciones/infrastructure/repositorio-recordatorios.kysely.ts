import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { Transaccion } from '../../../shared/base-de-datos';
import { RepositorioRecordatorios } from '../application/repositorio-recordatorios';
import type { Enviados, EventoRecordable, ReglaRecordatorio } from '../domain/recordatorios';

@Injectable()
export class RepositorioRecordatoriosKysely extends RepositorioRecordatorios {
  async reglas(trx: Transaccion): Promise<ReglaRecordatorio[]> {
    const { rows } = await sql<ReglaRecordatorio>`
      select evento, cada_horas as "cadaHoras", maximo from recordatorio_regla
      order by evento`.execute(trx);
    return rows;
  }

  async guardarReglas(
    trx: Transaccion,
    empresaId: string,
    reglas: ReglaRecordatorio[],
  ): Promise<void> {
    await sql`delete from recordatorio_regla`.execute(trx);
    for (const r of reglas) {
      await sql`
        insert into recordatorio_regla (empresa_id, evento, cada_horas, maximo)
        values (${empresaId}, ${r.evento}, ${r.cadaHoras}, ${r.maximo})`.execute(trx);
    }
  }

  async enviados(
    trx: Transaccion,
    evento: EventoRecordable,
    claves: string[],
  ): Promise<Map<string, Enviados>> {
    const { rows } = await sql<Enviados & { clave: string }>`
      select clave, enviados, ultimo from recordatorio
      where evento = ${evento} and clave = any(${claves}::text[])`.execute(trx);
    return new Map(rows.map(({ clave, ...hechos }) => [clave, hechos]));
  }

  async anotar(
    trx: Transaccion,
    empresaId: string,
    evento: EventoRecordable,
    clave: string,
    { enviados, ultimo }: Enviados,
  ): Promise<boolean> {
    const { rows } = await sql`
      insert into recordatorio (empresa_id, evento, clave, enviados, ultimo)
      values (${empresaId}, ${evento}, ${clave}, ${enviados}, ${ultimo})
      on conflict (empresa_id, evento, clave) do update
        set enviados = excluded.enviados, ultimo = excluded.ultimo
        where recordatorio.enviados = excluded.enviados - 1
      returning clave`.execute(trx);
    return rows.length > 0;
  }
}
