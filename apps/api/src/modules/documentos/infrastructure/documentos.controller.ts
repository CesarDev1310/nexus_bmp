import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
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
import { type Pagina, RespuestaPaginada } from '../../../shared/paginacion';
import { IdRuta } from '../../../shared/parametros';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { Acceso, type ContextoAcceso, Requiere } from '../../accesos';
import { DocumentosService, type VistaDocumento } from '../application/documentos.service';
import {
  CriteriosDocumentoDto,
  DocumentoEdicionDto,
  DocumentoNuevoDto,
  DocumentoVistaDto,
  ResponsableDto,
  VencimientoDto,
} from './dto';

// El límite de multer es holgado para que el exceso de 10 MB responda 422 con su motivo.
const ARCHIVO = FileInterceptor('archivo', {
  limits: { fileSize: MAXIMO_ADJUNTO + 1024 * 1024, files: 1, fields: 8 },
});

@ApiTags('documentos')
@Controller('documentos')
export class DocumentosController {
  constructor(private readonly documentos: DocumentosService) {}

  @Get()
  @Requiere('documentos', 'consultar')
  @RespuestaPaginada(DocumentoVistaDto)
  listar(
    @Acceso() acceso: ContextoAcceso,
    @Query() { pagina, tamano, ...criterios }: CriteriosDocumentoDto,
  ): Promise<Pagina<VistaDocumento>> {
    return this.documentos.listar(acceso, criterios, { pagina, tamano });
  }

  @Get('responsables')
  @Requiere('documentos', 'editar')
  @ApiOkResponse({ type: [ResponsableDto] })
  responsables(@Acceso() acceso: ContextoAcceso): Promise<ResponsableDto[]> {
    return this.documentos.responsables(acceso);
  }

  @Get('descargas/:token')
  @Requiere('documentos', 'consultar')
  async descargar(
    @Acceso() acceso: ContextoAcceso,
    @Param('token') token: string,
    @Req() peticion: Peticion,
  ): Promise<StreamableFile> {
    const { contenido, nombre, tipo, tamano } = await this.documentos.descargar(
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

  @Get(':id')
  @Requiere('documentos', 'consultar')
  @ApiOkResponse({ type: DocumentoVistaDto })
  detalle(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('documento') id: string,
  ): Promise<VistaDocumento> {
    return this.documentos.detalle(acceso, id);
  }

  @Post()
  @Requiere('documentos', 'crear')
  @UseInterceptors(ARCHIVO)
  @ApiConsumes('multipart/form-data')
  @ApiBody({ type: DocumentoNuevoDto })
  @ApiCreatedResponse()
  async crear(
    @Acceso() acceso: ContextoAcceso,
    @UploadedFile() archivo: ArchivoSubido | undefined,
    @Body() datos: DocumentoNuevoDto,
    @Req() peticion: Peticion,
  ): Promise<{ id: string }> {
    return { id: await this.documentos.crear(acceso, datos, archivo, origenDe(peticion)) };
  }

  @Post(':id/versiones')
  @HttpCode(204)
  @Requiere('documentos', 'editar')
  @UseInterceptors(ARCHIVO)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', properties: { archivo: { type: 'string', format: 'binary' } } },
  })
  @ApiNoContentResponse()
  nuevaVersion(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('documento') id: string,
    @UploadedFile() archivo: ArchivoSubido | undefined,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.documentos.nuevaVersion(acceso, id, archivo, origenDe(peticion));
  }

  @Put(':id')
  @HttpCode(204)
  @Requiere('documentos', 'editar')
  @ApiNoContentResponse()
  modificar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('documento') id: string,
    @Body() { version, ...datos }: DocumentoEdicionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.documentos.modificar(acceso, id, version, datos, origenDe(peticion));
  }

  @Put(':id/vencimiento')
  @HttpCode(204)
  @Requiere('documentos', 'editar')
  @ApiNoContentResponse()
  vencimiento(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('documento') id: string,
    @Body() { version, venceEl, anticipacionDias, responsables }: VencimientoDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.documentos.fijarVencimiento(
      acceso,
      id,
      version,
      { venceEl: venceEl ?? null, anticipacionDias, responsables },
      origenDe(peticion),
    );
  }

  @Delete(':id')
  @HttpCode(204)
  @Requiere('documentos', 'eliminar')
  @ApiNoContentResponse()
  eliminar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('documento') id: string,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.documentos.eliminar(acceso, id, origenDe(peticion));
  }

  @Post(':id/versiones/:versionId/enlace')
  @HttpCode(200)
  @Requiere('documentos', 'consultar')
  @ApiOkResponse()
  enlace(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('documento') id: string,
    @IdRuta('documento', 'versionId') versionId: string,
  ): Promise<{ url: string; expiraEn: Date }> {
    return this.documentos.enlace(acceso, id, versionId);
  }
}
