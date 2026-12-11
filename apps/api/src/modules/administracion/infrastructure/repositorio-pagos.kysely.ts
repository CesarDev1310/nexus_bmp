import { Injectable } from '@nestjs/common';
import { sql } from 'kysely';
import type { Transaccion } from '../../../shared/base-de-datos';
import {
  type CambiosPago,
  type MetodoGuardado,
  type Pago,
  RepositorioPagos,
} from '../application/repositorio-pagos';

const COLUMNAS = sql.raw(`
  id, suscripcion_id as "suscripcionId", plan, monto::float8 as monto, moneda, meses, origen,
  estado, proveedor, sesion_externa as "sesionExterna", to_char(ciclo_fin, 'YYYY-MM-DD') as "cicloFin",
  guardar_metodo as "guardarMetodo", intentos, proximo_intento as "proximoIntento",
  primer_fallo as "primerFallo", ultimo_error as "ultimoError", suspendio,
  creado_por as "creadoPor", fecha_creacion as "fechaCreacion", fecha_pago as "fechaPago"`);

@Injectable()
export class RepositorioPagosKysely extends RepositorioPagos {
  async insertar(trx: Transaccion, empresaId: string, p: Pago): Promise<void> {
    await sql`
      insert into pago (id, empresa_id, suscripcion_id, plan, monto, moneda, meses, origen, estado,
        proveedor, sesion_externa, ciclo_fin, guardar_metodo, intentos, proximo_intento,
        primer_fallo, ultimo_error, suspendio, creado_por, fecha_creacion, fecha_pago)
      values (${p.id}, ${empresaId}, ${p.suscripcionId}, ${p.plan}, ${p.monto}, ${p.moneda},
        ${p.meses}, ${p.origen}, ${p.estado}, ${p.proveedor}, ${p.sesionExterna}, ${p.cicloFin},
        ${p.guardarMetodo}, ${p.intentos}, ${p.proximoIntento}, ${p.primerFallo},
        ${p.ultimoError}, ${p.suspendio}, ${p.creadoPor}, ${p.fechaCreacion}, ${p.fechaPago})`.execute(
      trx,
    );
  }

  async insertarAutomatico(trx: Transaccion, empresaId: string, p: Pago): Promise<boolean> {
    const { rows } = await sql`
      insert into pago (id, empresa_id, suscripcion_id, plan, monto, moneda, meses, origen, estado,
        proveedor, sesion_externa, ciclo_fin, guardar_metodo, intentos, proximo_intento,
        primer_fallo, ultimo_error, suspendio, creado_por, fecha_creacion, fecha_pago)
      values (${p.id}, ${empresaId}, ${p.suscripcionId}, ${p.plan}, ${p.monto}, ${p.moneda},
        ${p.meses}, 'automatico', ${p.estado}, ${p.proveedor}, ${p.sesionExterna}, ${p.cicloFin},
        false, ${p.intentos}, ${p.proximoIntento}, ${p.primerFallo}, ${p.ultimoError},
        ${p.suspendio}, ${p.creadoPor}, ${p.fechaCreacion}, ${p.fechaPago})
      on conflict (suscripcion_id, ciclo_fin) where origen = 'automatico' do nothing
      returning id`.execute(trx);
    return rows.length === 1;
  }

  async buscar(trx: Transaccion, id: string): Promise<Pago | null> {
    const { rows } = await sql<Pago>`
      select ${COLUMNAS} from pago where id = ${id} for update`.execute(trx);
    return rows[0] ?? null;
  }

  async actualizar(trx: Transaccion, id: string, c: CambiosPago): Promise<void> {
    const tiene = <K extends keyof CambiosPago>(k: K) => k in c;
    await sql`
      update pago set
        estado = ${tiene('estado') ? c.estado : sql`estado`},
        sesion_externa = ${tiene('sesionExterna') ? c.sesionExterna : sql`sesion_externa`},
        intentos = ${tiene('intentos') ? c.intentos : sql`intentos`},
        proximo_intento = ${tiene('proximoIntento') ? c.proximoIntento : sql`proximo_intento`},
        primer_fallo = ${tiene('primerFallo') ? c.primerFallo : sql`primer_fallo`},
        ultimo_error = ${tiene('ultimoError') ? c.ultimoError : sql`ultimo_error`},
        suspendio = ${tiene('suspendio') ? c.suspendio : sql`suspendio`},
        fecha_pago = ${tiene('fechaPago') ? c.fechaPago : sql`fecha_pago`}
      where id = ${id}`.execute(trx);
  }

  async recientes(trx: Transaccion, limite: number): Promise<Pago[]> {
    const { rows } = await sql<Pago>`
      select ${COLUMNAS} from pago order by fecha_creacion desc limit ${limite}`.execute(trx);
    return rows;
  }

  async expirarPendientes(trx: Transaccion, suscripcionId: string): Promise<void> {
    await sql`
      update pago set estado = 'expirado'
      where suscripcion_id = ${suscripcionId} and estado = 'pendiente' and origen = 'manual'`.execute(
      trx,
    );
  }

  async automaticoDeCiclo(
    trx: Transaccion,
    suscripcionId: string,
    cicloFin: string,
  ): Promise<Pago | null> {
    const { rows } = await sql<Pago>`
      select ${COLUMNAS} from pago
      where suscripcion_id = ${suscripcionId} and ciclo_fin = ${cicloFin}
        and origen = 'automatico'`.execute(trx);
    return rows[0] ?? null;
  }

  async porReintentar(trx: Transaccion, ahora: Date): Promise<Pago[]> {
    const { rows } = await sql<Pago>`
      select ${COLUMNAS} from pago
      where origen = 'automatico' and estado = 'fallido' and proximo_intento <= ${ahora}
      order by proximo_intento`.execute(trx);
    return rows;
  }

  async fallidosAbiertos(trx: Transaccion): Promise<Pago[]> {
    const { rows } = await sql<Pago>`
      select ${COLUMNAS} from pago
      where origen = 'automatico' and estado = 'fallido' and suspendio = false
        and primer_fallo is not null`.execute(trx);
    return rows;
  }

  async conSuspension(trx: Transaccion): Promise<Pago[]> {
    const { rows } = await sql<Pago>`
      select ${COLUMNAS} from pago where suspendio = true`.execute(trx);
    return rows;
  }

  async metodo(trx: Transaccion): Promise<MetodoGuardado | null> {
    const { rows } = await sql<MetodoGuardado>`
      select proveedor, referencia, etiqueta, creado_por as "creadoPor", fecha
      from metodo_pago`.execute(trx);
    return rows[0] ?? null;
  }

  async guardarMetodo(trx: Transaccion, empresaId: string, m: MetodoGuardado): Promise<void> {
    await sql`
      insert into metodo_pago (empresa_id, proveedor, referencia, etiqueta, creado_por, fecha)
      values (${empresaId}, ${m.proveedor}, ${m.referencia}, ${m.etiqueta}, ${m.creadoPor}, ${m.fecha})
      on conflict (empresa_id) do update set
        proveedor = excluded.proveedor, referencia = excluded.referencia,
        etiqueta = excluded.etiqueta, creado_por = excluded.creado_por, fecha = excluded.fecha`.execute(
      trx,
    );
  }

  async quitarMetodo(trx: Transaccion): Promise<void> {
    await sql`delete from metodo_pago`.execute(trx);
  }

  async renovacionAutomatica(trx: Transaccion, suscripcionId: string): Promise<boolean> {
    const { rows } = await sql<{ valor: boolean }>`
      select renovacion_automatica as valor from suscripcion where id = ${suscripcionId}`.execute(
      trx,
    );
    return rows[0]?.valor ?? false;
  }

  async fijarRenovacionAutomatica(
    trx: Transaccion,
    suscripcionId: string,
    valor: boolean,
  ): Promise<void> {
    await sql`
      update suscripcion set renovacion_automatica = ${valor} where id = ${suscripcionId}`.execute(
      trx,
    );
  }

  async registrarSesion(
    trx: Transaccion,
    s: {
      proveedor: string;
      sesionExterna: string;
      empresaId: string;
      pagoId: string;
      creada: Date;
    },
  ): Promise<void> {
    await sql`
      insert into operacion.sesion_pago (proveedor, sesion_externa, empresa_id, pago_id, creada)
      values (${s.proveedor}, ${s.sesionExterna}, ${s.empresaId}, ${s.pagoId}, ${s.creada})
      on conflict do nothing`.execute(trx);
  }

  async sesion(
    trx: Transaccion,
    proveedor: string,
    sesionExterna: string,
  ): Promise<{ empresaId: string; pagoId: string } | null> {
    const { rows } = await sql<{ empresaId: string; pagoId: string }>`
      select empresa_id as "empresaId", pago_id as "pagoId" from operacion.sesion_pago
      where proveedor = ${proveedor} and sesion_externa = ${sesionExterna}`.execute(trx);
    return rows[0] ?? null;
  }

  async registrarEvento(
    trx: Transaccion,
    e: { proveedor: string; eventoId: string; tipo: string; empresaId: string; recibido: Date },
  ): Promise<boolean> {
    const { rows } = await sql`
      insert into operacion.evento_pago (proveedor, evento_id, tipo, empresa_id, recibido)
      values (${e.proveedor}, ${e.eventoId}, ${e.tipo}, ${e.empresaId}, ${e.recibido})
      on conflict do nothing
      returning evento_id`.execute(trx);
    return rows.length === 1;
  }
}
