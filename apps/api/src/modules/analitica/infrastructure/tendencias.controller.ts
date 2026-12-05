/** HU-066. */
import { Controller, Get, Query, Req, StreamableFile } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiProduces,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { IsIn, IsOptional, IsUUID, Matches } from 'class-validator';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { Acceso, type ContextoAcceso, Requiere } from '../../accesos';
import { type Tendencias, TendenciasService } from '../application/tendencias.service';
import { type Agrupacion, AGRUPACIONES } from '../domain/periodos';

const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const FORMATO_MES = { message: 'Indique un mes como AAAA-MM.' };

class CriteriosTendenciaDto {
  @ApiPropertyOptional({ example: '2026-01' })
  @IsOptional()
  @Matches(MES, FORMATO_MES)
  desde?: string;

  @ApiPropertyOptional({ example: '2026-12' })
  @IsOptional()
  @Matches(MES, FORMATO_MES)
  hasta?: string;

  @ApiPropertyOptional({ enum: AGRUPACIONES, default: 'mes' })
  @IsOptional()
  @IsIn(AGRUPACIONES)
  agrupacion: Agrupacion = 'mes';

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  areaId?: string;
}

class PeriodoDto {
  @ApiProperty() clave!: string;
  @ApiProperty() etiqueta!: string;
}

class SerieDto {
  @ApiProperty() clave!: string;
  @ApiProperty() titulo!: string;
  @ApiProperty({ type: 'array', items: { type: 'number', nullable: true } })
  valores!: (number | null)[];
  @ApiProperty({ type: [String] }) textos!: string[];
}

class AreaFiltroDto {
  @ApiProperty() id!: string;
  @ApiProperty() nombre!: string;
}

class TendenciasDto {
  @ApiProperty() desde!: string;
  @ApiProperty() hasta!: string;
  @ApiProperty({ enum: AGRUPACIONES }) agrupacion!: string;
  @ApiProperty({ type: [PeriodoDto] }) periodos!: PeriodoDto[];
  @ApiProperty({ type: [SerieDto] }) series!: SerieDto[];
  @ApiProperty({ type: [AreaFiltroDto] }) areas!: AreaFiltroDto[];
}

@ApiTags('reportes')
@Controller('reportes/tendencias')
export class TendenciasController {
  constructor(private readonly tendencias: TendenciasService) {}

  @Get()
  @Requiere('reportes', 'consultar')
  @ApiOkResponse({ type: TendenciasDto })
  consultar(
    @Acceso() acceso: ContextoAcceso,
    @Query() criterios: CriteriosTendenciaDto,
  ): Promise<Tendencias> {
    return this.tendencias.consultar(acceso, criterios);
  }

  @Get('pdf')
  @Requiere('reportes', 'exportar')
  @ApiProduces('application/pdf')
  @ApiOkResponse()
  async imprimir(
    @Acceso() acceso: ContextoAcceso,
    @Query() criterios: CriteriosTendenciaDto,
    @Req() peticion: Peticion,
  ): Promise<StreamableFile> {
    const contenido = await this.tendencias.imprimir(acceso, criterios, origenDe(peticion));
    return new StreamableFile(contenido, {
      type: 'application/pdf',
      length: contenido.length,
      disposition: 'attachment; filename="tendencias.pdf"',
    });
  }
}
