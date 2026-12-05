import type { Empresa } from '../../empresas';
import type { EmpresaDetalleDto } from './dto';

export function vistaEmpresa(e: Empresa): EmpresaDetalleDto {
  return {
    id: e.id,
    razonSocial: e.razonSocial,
    nombreComercial: e.nombreComercial,
    identificadorTributario: e.identificadorTributario,
    pais: e.pais,
    direccion: e.direccion,
    moneda: e.moneda,
    zonaHoraria: e.zonaHoraria,
    correoContacto: e.correoContacto,
    telefonoContacto: e.telefonoContacto,
    estado: e.estado,
    modulos: e.modulos,
    formatoFecha: e.formatoFecha,
    idioma: e.idioma,
    prefijoSolicitud: e.prefijoSolicitud,
    prefijoOrden: e.prefijoOrden,
    toleranciaOrdenes: e.toleranciaOrdenes,
    aprobadorRespaldoId: e.aprobadorRespaldoId,
    tieneLogo: e.logoClave !== null,
    version: e.version,
  };
}
