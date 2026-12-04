import { inject, Pipe, type PipeTransform } from '@angular/core';
import { AccesoService, type Empresa } from './acceso.service';

/** Fecha y hora con el formato y la zona horaria de la empresa (HU-006). */
export function formatearFecha(
  instante: string | null | undefined,
  formato: Empresa['formatoFecha'],
  zonaHoraria: string | undefined,
  conHora: boolean,
): string {
  if (!instante) return '';
  const partes = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: zonaHoraria,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(instante))
      .map((p) => [p.type, p.value]),
  );
  const fecha = formato
    .replace('DD', partes['day'])
    .replace('MM', partes['month'])
    .replace('YYYY', partes['year']);
  return conHora ? `${fecha} ${partes['hour']}:${partes['minute']}` : fecha;
}

@Pipe({ name: 'fecha', pure: false })
export class FechaPipe implements PipeTransform {
  private readonly acceso = inject(AccesoService);

  transform(instante: string | null | undefined, conHora = true): string {
    const empresa = this.acceso.empresa();
    return formatearFecha(
      instante,
      empresa?.formatoFecha ?? 'DD/MM/YYYY',
      empresa?.zonaHoraria,
      conHora,
    );
  }
}
