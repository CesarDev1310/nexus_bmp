import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Req,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { ArchivoSubido } from '../../../shared/archivos';
import { MAXIMO_ADJUNTO } from '../../../shared/documentos';
import { IdRuta } from '../../../shared/parametros';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { Acceso, type ContextoAcceso, Requiere, RequiereModulo } from '../../accesos';
import { AdjuntosService } from '../application/adjuntos.service';
import { AdjuntoNuevoDto, SensibleDto } from './dto';

/** El adjunto hereda los permisos de su solicitud (HU-034 CA3). */
@ApiTags('adjuntos')
@Controller()
export class AdjuntosController {
  constructor(private readonly adjuntos: AdjuntosService) {}

  @Post('solicitudes/:id/adjuntos')
  @Requiere('solicitudes', 'editar')
  // El límite de multer es holgado para que el exceso de 10 MB responda 422 con su motivo.
  @UseInterceptors(
    FileInterceptor('archivo', {
      limits: { fileSize: MAXIMO_ADJUNTO + 1024 * 1024, files: 1, fields: 2 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        archivo: { type: 'string', format: 'binary' },
        requisito: { type: 'string' },
        sensible: { type: 'boolean' },
      },
    },
  })
  @ApiCreatedResponse()
  async subir(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('solicitud') id: string,
    @UploadedFile() archivo: ArchivoSubido | undefined,
    @Body() carga: AdjuntoNuevoDto,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    return { id: await this.adjuntos.subir(acceso, id, archivo, carga, origenDe(peticion)) };
  }

  @Delete('solicitudes/:id/adjuntos/:adjuntoId')
  @HttpCode(204)
  @Requiere('solicitudes', 'editar')
  @ApiNoContentResponse()
  retirar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('solicitud') id: string,
    @IdRuta('adjunto', 'adjuntoId') adjuntoId: string,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.adjuntos.retirar(acceso, id, adjuntoId, origenDe(peticion));
  }

  @Put('adjuntos/:id/sensible')
  @HttpCode(204)
  @RequiereModulo('solicitudes')
  @ApiNoContentResponse()
  marcar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('adjunto') id: string,
    @Body() { sensible, motivo }: SensibleDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.adjuntos.marcarSensible(acceso, id, sensible, motivo, origenDe(peticion));
  }

  @Post('adjuntos/:id/enlace')
  @HttpCode(200)
  @RequiereModulo('solicitudes')
  @ApiOkResponse()
  enlace(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('adjunto') id: string,
  ): Promise<{ url: string; expiraEn: Date }> {
    return this.adjuntos.enlace(acceso, id);
  }

  @Get('descargas/:token')
  @RequiereModulo('solicitudes')
  async descargar(
    @Acceso() acceso: ContextoAcceso,
    @Param('token') token: string,
    @Req() peticion: Peticion,
  ): Promise<StreamableFile> {
    const { contenido, nombre, tipo, tamano } = await this.adjuntos.descargar(
      acceso,
      token,
      origenDe(peticion),
    );
    const simple = nombre.replace(/[^\x20-\x7e]|"/g, '_');
    return new StreamableFile(contenido, {
      type: tipo,
      length: tamano,
      disposition: `attachment; filename="${simple}"; filename*=UTF-8''${encodeURIComponent(nombre)}`,
    });
  }
}
