import {
  Body,
  Controller,
  Get,
  HttpCode,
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
  ApiNoContentResponse,
  ApiOkResponse,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { ArchivoSubido } from '../../../shared/archivos';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { Acceso, ConAcceso, type ContextoAcceso, Requiere } from '../../accesos';
import { MAXIMO_LOGO, ParametrosService } from '../application/parametros.service';
import { CalendarioDto, CalendarioVistaDto, EmpresaDetalleDto, ParametrosDto } from './dto';
import { vistaEmpresa } from './vistas';

@ApiTags('empresa')
@Controller('empresa')
export class EmpresaController {
  constructor(private readonly parametros: ParametrosService) {}

  /** Datos de la empresa propia: moneda, zona horaria, formato y módulos. */
  @Get()
  @ConAcceso()
  @ApiOkResponse({ type: EmpresaDetalleDto })
  async empresa(@Acceso() acceso: ContextoAcceso): Promise<EmpresaDetalleDto> {
    return vistaEmpresa(await this.parametros.empresa(acceso.empresaId));
  }

  @Put('parametros')
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  @ApiNoContentResponse()
  actualizar(
    @Acceso() acceso: ContextoAcceso,
    @Body() { version, ...parametros }: ParametrosDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.parametros.actualizar(acceso, version, parametros, origenDe(peticion));
  }

  @Get('calendario')
  @Requiere('configuracion', 'consultar')
  @ApiOkResponse({ type: CalendarioVistaDto })
  calendario(@Acceso() acceso: ContextoAcceso): Promise<CalendarioVistaDto> {
    return this.parametros.calendario(acceso.empresaId);
  }

  @Put('calendario')
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  @ApiNoContentResponse()
  guardarCalendario(
    @Acceso() acceso: ContextoAcceso,
    @Body() { version, diasLaborables, feriados }: CalendarioDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.parametros.guardarCalendario(
      acceso,
      version,
      diasLaborables,
      feriados,
      origenDe(peticion),
    );
  }

  @Put('logo')
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  // El límite de multer es holgado para que el exceso de 1 MB responda 422 con su motivo.
  @UseInterceptors(
    FileInterceptor('archivo', { limits: { fileSize: 2 * MAXIMO_LOGO, files: 1, fields: 0 } }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: { type: 'object', properties: { archivo: { type: 'string', format: 'binary' } } },
  })
  guardarLogo(
    @Acceso() acceso: ContextoAcceso,
    @UploadedFile() archivo: ArchivoSubido | undefined,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.parametros.guardarLogo(acceso, archivo, origenDe(peticion));
  }

  @Get('logo')
  @ConAcceso()
  @ApiProduces('image/png', 'image/jpeg')
  async logo(@Acceso() acceso: ContextoAcceso): Promise<StreamableFile> {
    const { contenido, tipo } = await this.parametros.logo(acceso.empresaId);
    return new StreamableFile(contenido, { type: tipo });
  }
}
