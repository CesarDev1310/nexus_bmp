import { Injectable } from '@nestjs/common';
import { tablas, type Transaccion } from '../../../shared/base-de-datos';
import { RepositorioEmpresas } from '../application/repositorio-empresas';
import type { EstadoEmpresa, ResumenEmpresa } from '../domain/empresa';

interface TablasEmpresas {
  empresa: { id: string; nombre_comercial: string; estado: EstadoEmpresa };
}

@Injectable()
export class RepositorioEmpresasKysely extends RepositorioEmpresas {
  async buscar(trx: Transaccion, empresaId: string): Promise<ResumenEmpresa | null> {
    const fila = await tablas<TablasEmpresas>(trx)
      .selectFrom('empresa')
      .select(['id', 'nombre_comercial', 'estado'])
      .where('id', '=', empresaId)
      .executeTakeFirst();
    return fila
      ? { id: fila.id, nombreComercial: fila.nombre_comercial, estado: fila.estado }
      : null;
  }
}
