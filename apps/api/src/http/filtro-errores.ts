import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import type { Response } from 'express';
import { AuditoriaService } from '../modules/auditoria';
import { DemasiadasPeticiones, ErrorApi, ErrorDeAcceso } from '../shared/errores';
import { origenDe, type Peticion } from '../shared/peticion';

/** Formato único de error (HU-077 CA4). */
export class ErrorDto {
  @ApiProperty() codigo!: string;
  @ApiProperty() mensaje!: string;
  @ApiProperty({ type: String, nullable: true }) campo!: string | null;
  @ApiProperty({ format: 'uuid' }) correlacionId!: string;
}

const POR_ESTADO: Record<number, [string, string]> = {
  400: ['PETICION_INVALIDA', 'La petición no es válida.'],
  404: ['NO_ENCONTRADO', 'No se encontró el recurso.'],
  405: ['METODO_NO_PERMITIDO', 'Método no permitido.'],
  413: ['DEMASIADO_GRANDE', 'La petición es demasiado grande.'],
};

@Catch()
export class FiltroErrores implements ExceptionFilter {
  private readonly log = new Logger('Errores');

  constructor(private readonly auditoria: AuditoriaService) {}

  async catch(error: unknown, host: ArgumentsHost): Promise<void> {
    const peticion = host.switchToHttp().getRequest<Peticion>();
    const respuesta = host.switchToHttp().getResponse<Response>();

    let estado = 500;
    let codigo = 'ERROR_INTERNO';
    let mensaje = 'Ocurrió un error inesperado.';
    let campo: string | null = null;

    if (error instanceof ErrorApi) {
      ({ estado, codigo, campo } = error);
      mensaje = error.message;
      if (error instanceof ErrorDeAcceso) await this.auditarAcceso(error, peticion);
    } else if (error instanceof HttpException) {
      estado = error.getStatus();
      [codigo, mensaje] = POR_ESTADO[estado] ?? [codigo, mensaje];
    } else {
      // Solo tipo y traza: el mensaje de un error de base de datos puede llevar datos.
      const detalle = error instanceof Error ? error.stack?.split('\n').slice(1).join('\n') : '';
      const nombre = error instanceof Error ? error.name : typeof error;
      this.log.error(`${peticion.correlacionId} ${nombre}\n${detalle ?? ''}`);
    }

    if (error instanceof DemasiadasPeticiones) {
      respuesta.setHeader('Retry-After', String(DemasiadasPeticiones.REINTENTAR_EN_SEG));
    }
    try {
      await peticion.alResponder?.(estado, codigo);
    } catch {
      this.log.error(`${peticion.correlacionId} No se pudo anotar la llamada`);
    }

    respuesta
      .status(estado)
      .json({ codigo, mensaje, campo, correlacionId: peticion.correlacionId } satisfies ErrorDto);
  }

  /** 403 y 404 por control de acceso se auditan (D-09, RF-015.06). */
  private async auditarAcceso(error: ErrorDeAcceso, peticion: Peticion): Promise<void> {
    const sesion = peticion.sesion;
    if (!sesion) return;
    try {
      await this.auditoria.registrarAparte(
        sesion.empresaId,
        {
          usuarioId: sesion.usuarioId,
          accion: 'acceso.denegado',
          entidad: error.entidad,
          entidadId: error.entidadId,
          resultado: 'denegado',
        },
        origenDe(peticion),
      );
    } catch {
      this.log.error(`${peticion.correlacionId} No se pudo auditar el acceso denegado`);
    }
  }
}
