/** Errores de la aplicación. El filtro HTTP los traduce al formato único (HU-077 CA4). */
export class ErrorApi extends Error {
  constructor(
    readonly estado: number,
    readonly codigo: string,
    mensaje: string,
    readonly campo: string | null = null,
  ) {
    super(mensaje);
  }
}

export class NoAutenticado extends ErrorApi {
  constructor(codigo = 'SESION_INVALIDA', mensaje = 'Inicie sesión para continuar.') {
    super(401, codigo, mensaje);
  }
}

/** Fallo de control de acceso: el filtro lo audita (D-09). */
export abstract class ErrorDeAcceso extends ErrorApi {
  constructor(
    estado: number,
    codigo: string,
    mensaje: string,
    readonly entidad: string,
    readonly entidadId: string | null,
  ) {
    super(estado, codigo, mensaje);
  }
}

export class AccesoDenegado extends ErrorDeAcceso {
  constructor(entidad: string, entidadId: string | null = null) {
    super(403, 'ACCESO_DENEGADO', 'No tiene permiso para esta acción.', entidad, entidadId);
  }
}

/** Inexistente o de otra empresa: ambos casos son indistinguibles a propósito. */
export class RecursoNoEncontrado extends ErrorDeAcceso {
  constructor(entidad: string, entidadId: string | null = null) {
    super(404, 'NO_ENCONTRADO', 'No se encontró el recurso.', entidad, entidadId);
  }
}

export class ErrorValidacion extends ErrorApi {
  constructor(mensaje: string, campo: string | null) {
    super(422, 'VALIDACION', mensaje, campo);
  }
}

/** Estado incompatible con la acción o dato duplicado. */
export class Conflicto extends ErrorApi {
  constructor(codigo: string, mensaje: string, campo: string | null = null) {
    super(409, codigo, mensaje, campo);
  }
}

/** Control optimista por `version` (sección 2.2). */
export class ConflictoVersion extends Conflicto {
  constructor() {
    super('CONFLICTO_VERSION', 'El registro cambió mientras lo editaba. Vuelva a cargarlo.');
  }
}

export class DemasiadasPeticiones extends ErrorApi {
  /** La ventana de todos los límites es de un minuto. */
  static readonly REINTENTAR_EN_SEG = 60;

  constructor() {
    super(429, 'DEMASIADAS_PETICIONES', 'Demasiadas peticiones. Intente en un minuto.');
  }
}
