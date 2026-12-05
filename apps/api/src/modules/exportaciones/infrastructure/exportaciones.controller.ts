import { Controller, Get, StreamableFile } from '@nestjs/common';
import { ApiOkResponse, ApiProduces, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IdRuta } from '../../../shared/parametros';
import { Acceso, ConAcceso, type ContextoAcceso } from '../../accesos';
import { ExportacionesService, TIPO_ARCHIVO } from '../application/exportaciones.service';

class ExportacionDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['csv', 'xlsx'] }) formato!: string;
  @ApiProperty({ enum: ['Pendiente', 'Lista', 'Fallida'] }) estado!: string;
  @ApiProperty({ nullable: true, type: Number }) filas!: number | null;
}

/** Exportaciones grandes: estado y descarga. El servicio exige ser quien la pidió. */
@ApiTags('exportaciones')
@Controller('exportaciones')
export class ExportacionesController {
  constructor(private readonly exportaciones: ExportacionesService) {}

  @Get(':id')
  @ConAcceso()
  @ApiOkResponse({ type: ExportacionDto })
  async estado(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('exportacion') id: string,
  ): Promise<ExportacionDto> {
    const { formato, estado, filas } = await this.exportaciones.estado(acceso, id);
    return { id, formato, estado, filas };
  }

  @Get(':id/archivo')
  @ConAcceso()
  @ApiProduces(TIPO_ARCHIVO.csv, TIPO_ARCHIVO.xlsx)
  async archivo(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('exportacion') id: string,
  ): Promise<StreamableFile> {
    const { contenido, formato, nombre } = await this.exportaciones.archivo(acceso, id);
    return new StreamableFile(contenido, {
      type: TIPO_ARCHIVO[formato],
      disposition: `attachment; filename="${nombre}"`,
    });
  }
}
