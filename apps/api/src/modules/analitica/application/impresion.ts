export interface SerieImpresa {
  titulo: string;
  /** Nulo es "sin información". */
  valores: (number | null)[];
  textos: string[];
}

export interface TendenciasImpresas {
  empresa: string;
  autor: string;
  /** Fecha y hora de generación, con el formato de la empresa. */
  generado: string;
  filtros: string[];
  periodos: string[];
  series: SerieImpresa[];
}

export abstract class GeneradorPdfTendencias {
  abstract generar(datos: TendenciasImpresas): Promise<Buffer>;
}
