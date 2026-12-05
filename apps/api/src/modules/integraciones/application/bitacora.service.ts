/** HU-069 CA2: qué pasó con cada llamada, consultable durante 90 días. */
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { TenantDb } from '../../../shared/base-de-datos';
import {
  type ConsultaPaginada,
  desplazamiento,
  type Pagina,
  pagina,
} from '../../../shared/paginacion';
import { Reloj } from '../../../shared/reloj';
import { Planificador } from '../../../shared/tareas';
import { RepositorioEmpresas } from '../../empresas';
import { DIAS_DE_REGISTRO } from '../domain/credencial';
import {
  type Anotacion,
  type FiltroRegistro,
  type Registrada,
  RepositorioIntegraciones,
} from './repositorio';

@Injectable()
export class BitacoraService implements OnModuleInit {
  /** Solo evita repetir trabajo: purgar dos veces, o desde dos instancias, no hace daño. */
  private ultimaPurga = 0;

  constructor(
    private readonly db: TenantDb,
    private readonly reloj: Reloj,
    private readonly repositorio: RepositorioIntegraciones,
    private readonly empresas: RepositorioEmpresas,
    private readonly planificador: Planificador,
  ) {}

  onModuleInit(): void {
    this.planificador.registrar({
      nombre: 'registro-integraciones',
      ejecutar: () => this.purgar(),
    });
  }

  anotar(empresaId: string, anotacion: Omit<Anotacion, 'fecha'>): Promise<void> {
    return this.db.enEmpresa(empresaId, (trx) =>
      this.repositorio.anotar(trx, empresaId, {
        ...anotacion,
        operacion: anotacion.operacion.slice(0, 200),
        error: anotacion.error?.slice(0, 100) ?? null,
        fecha: this.reloj.ahora(),
      }),
    );
  }

  consultar(
    empresaId: string,
    filtro: FiltroRegistro,
    consulta: ConsultaPaginada,
  ): Promise<Pagina<Registrada>> {
    return this.db.enEmpresa(empresaId, async (trx) => {
      const { elementos, total } = await this.repositorio.registro(
        trx,
        filtro,
        this.limite(),
        consulta.tamano,
        desplazamiento(consulta),
      );
      return pagina(elementos, total, consulta);
    });
  }

  /** Recorre todas las empresas, así que basta con una vez al día. */
  async purgar(): Promise<void> {
    const ahora = this.reloj.ahora().getTime();
    if (ahora - this.ultimaPurga < 86_400_000) return;
    const empresas = await this.db.comoPlataforma((trx) => this.empresas.ids(trx));
    for (const { id, depuradaEn } of empresas) {
      if (depuradaEn) continue;
      await this.db.enEmpresa(id, (trx) => this.repositorio.purgar(trx, this.limite()));
    }
    this.ultimaPurga = ahora;
  }

  private limite(): Date {
    return new Date(this.reloj.ahora().getTime() - DIAS_DE_REGISTRO * 86_400_000);
  }
}
