/** HU-023: directorio de proveedores. */

export interface DatosProveedor {
  razonSocial: string;
  identificador: string;
  pais: string;
  rubro: string;
  contactoNombre: string;
  contactoCorreo: string;
  contactoTelefono: string;
  condicionesPago: string;
  activo: boolean;
}

export interface Proveedor extends DatosProveedor {
  id: string;
  /** Los únicos dígitos de la cuenta que se muestran. */
  cuentaFinal: string | null;
  version: number;
}

export interface Invalido {
  campo: string;
  mensaje: string;
}

const CUENTA = /^[A-Z0-9]{6,34}$/;

/** Sin espacios ni guiones; null si no parece un número de cuenta o un IBAN. */
export function cuentaLimpia(cuenta: string): string | null {
  const limpia = cuenta.replace(/[\s-]/g, '').toUpperCase();
  return CUENTA.test(limpia) ? limpia : null;
}

export function proveedorInvalido(datos: DatosProveedor): Invalido | null {
  if (!/^[A-Z]{2}$/.test(datos.pais)) {
    return { campo: 'pais', mensaje: 'Use un código de país de dos letras.' };
  }
  if (datos.pais === 'PE' && !/^\d{11}$/.test(datos.identificador)) {
    return { campo: 'identificador', mensaje: 'El RUC tiene 11 dígitos.' };
  }
  if (!/^\+[1-9]\d{7,14}$/.test(datos.contactoTelefono)) {
    return {
      campo: 'contactoTelefono',
      mensaje: 'Use el formato internacional, como +51987654321.',
    };
  }
  return null;
}
