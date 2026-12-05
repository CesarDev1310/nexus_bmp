import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiOkResponse,
  ApiProduces,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import type { Response } from 'express';
import { Fecha } from '../../../shared/dto';
import { ConsultaPaginada, type Pagina, RespuestaPaginada } from '../../../shared/paginacion';
import { IdRuta } from '../../../shared/parametros';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { Acceso, type ContextoAcceso, Requiere } from '../../accesos';
import { ExportacionesService, responderExportacion, TIPO_ARCHIVO } from '../../exportaciones';
import {
  BitacoraService,
  type CriteriosBitacora,
  type Entrada,
} from '../application/bitacora.service';

const RESULTADOS = ['exito', 'fallo', 'denegado'] as const;

class CriteriosActividadDto extends ConsultaPaginada {
  @Fecha({ opcional: true })
  desde?: string;

  @Fecha({ opcional: true })
  hasta?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(60)
  accion?: string;
}

class CriteriosBitacoraDto extends CriteriosActividadDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  usuarioId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(60)
  entidad?: string;

  @ApiPropertyOptional({ enum: RESULTADOS })
  @IsOptional()
  @IsIn(RESULTADOS)
  resultado?: (typeof RESULTADOS)[number];
}

class ExportacionBitacoraDto extends CriteriosBitacoraDto {
  @ApiProperty({ enum: ['csv', 'xlsx'] })
  @IsIn(['csv', 'xlsx'])
  formato!: 'csv' | 'xlsx';
}

class EntradaDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, format: 'date-time' }) fecha!: Date;
  @ApiProperty({ type: String, nullable: true }) usuarioId!: string | null;
  @ApiProperty() usuario!: string;
  @ApiProperty() accion!: string;
  @ApiProperty() entidad!: string;
  @ApiProperty({ type: String, nullable: true }) entidadId!: string | null;
  @ApiProperty({ enum: RESULTADOS }) resultado!: string;
  @ApiProperty({ type: String, nullable: true }) ip!: string | null;
  @ApiProperty({ type: Object, nullable: true }) detalle!: object | null;
}

function criteriosDe({
  pagina: _p,
  tamano: _t,
  buscar: _b,
  ...criterios
}: CriteriosBitacoraDto): CriteriosBitacora {
  return Object.fromEntries(
    Object.entries(criterios).filter(([, valor]) => valor !== undefined && valor !== ''),
  );
}

@ApiTags('auditoria')
@Controller()
export class BitacoraController {
  constructor(
    private readonly bitacora: BitacoraService,
    private readonly exportaciones: ExportacionesService,
  ) {}

  @Get('auditoria')
  @Requiere('auditoria', 'consultar')
  @RespuestaPaginada(EntradaDto)
  listar(
    @Acceso() acceso: ContextoAcceso,
    @Query() consulta: CriteriosBitacoraDto,
    @Req() peticion: Peticion,
  ): Promise<Pagina<Entrada>> {
    return this.bitacora.listar(acceso, criteriosDe(consulta), consulta, origenDe(peticion));
  }

  @Get('auditoria/opciones')
  @Requiere('auditoria', 'consultar')
  @ApiOkResponse()
  opciones(@Acceso() acceso: ContextoAcceso) {
    return this.bitacora.opciones(acceso);
  }

  @Post('auditoria/exportar')
  @HttpCode(200)
  @Requiere('auditoria', 'exportar')
  @ApiProduces(TIPO_ARCHIVO.csv, TIPO_ARCHIVO.xlsx)
  @ApiAcceptedResponse()
  async exportar(
    @Acceso() acceso: ContextoAcceso,
    @Body() { formato, ...consulta }: ExportacionBitacoraDto,
    @Req() peticion: Peticion,
    @Res({ passthrough: true }) respuesta: Response,
  ): Promise<StreamableFile | { exportacionId: string; filas: number }> {
    const pedido = await this.exportaciones.pedir(
      acceso,
      'auditoria',
      formato,
      { ...criteriosDe(consulta) },
      origenDe(peticion),
    );
    return responderExportacion(pedido, formato, 'auditoria', respuesta);
  }

  @Get('usuarios/:id/actividad')
  @Requiere('auditoria', 'consultar')
  @RespuestaPaginada(EntradaDto)
  actividad(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('usuario') id: string,
    @Query() consulta: CriteriosActividadDto,
    @Req() peticion: Peticion,
  ): Promise<Pagina<Entrada>> {
    return this.bitacora.actividad(acceso, id, criteriosDe(consulta), consulta, origenDe(peticion));
  }
}
