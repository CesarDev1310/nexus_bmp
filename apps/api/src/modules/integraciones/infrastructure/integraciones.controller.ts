import { Body, Controller, Get, HttpCode, Post, Put, Query, Req } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { ConsultaPaginada, type Pagina, RespuestaPaginada } from '../../../shared/paginacion';
import { IdRuta } from '../../../shared/parametros';
import { origenDe, type Peticion } from '../../../shared/peticion';
import { Acceso, type ContextoAcceso, Requiere } from '../../accesos';
import { BitacoraService } from '../application/bitacora.service';
import { CredencialesService, type VistaCredencial } from '../application/credenciales.service';
import type { Entrega, Registrada, Webhook } from '../application/repositorio';
import { WebhooksService } from '../application/webhooks.service';
import {
  CredencialDto,
  CredencialVistaDto,
  CriteriosRegistroDto,
  EntregaDto,
  RegistroDto,
  WebhookDto,
  WebhookEdicionDto,
  WebhookVistaDto,
} from './dto';

/** HU-048, HU-069 y HU-081: lo gestiona quien administra la empresa. */
@ApiTags('integraciones')
@Controller('integraciones')
export class IntegracionesController {
  constructor(
    private readonly credenciales: CredencialesService,
    private readonly webhooks: WebhooksService,
    private readonly bitacora: BitacoraService,
  ) {}

  @Get('credenciales')
  @Requiere('configuracion', 'editar')
  @ApiOkResponse({ type: [CredencialVistaDto] })
  listar(@Acceso() { empresaId }: ContextoAcceso): Promise<VistaCredencial[]> {
    return this.credenciales.listar(empresaId);
  }

  /** La clave no se vuelve a mostrar. */
  @Post('credenciales')
  @Requiere('configuracion', 'editar')
  @ApiCreatedResponse()
  crear(
    @Acceso() acceso: ContextoAcceso,
    @Body() datos: CredencialDto,
    @Req() peticion: Peticion,
  ): Promise<{ id: string; clave: string }> {
    return this.credenciales.crear(acceso, datos, origenDe(peticion));
  }

  @Post('credenciales/:id/rotacion')
  @HttpCode(200)
  @Requiere('configuracion', 'editar')
  @ApiOkResponse()
  rotar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('credencial') id: string,
    @Req() peticion: Peticion,
  ): Promise<{ clave: string }> {
    return this.credenciales.rotar(acceso, id, origenDe(peticion));
  }

  @Post('credenciales/:id/revocacion')
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  @ApiNoContentResponse()
  revocar(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('credencial') id: string,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.credenciales.revocar(acceso, id, origenDe(peticion));
  }

  @Get('webhooks')
  @Requiere('configuracion', 'editar')
  @ApiOkResponse({ type: [WebhookVistaDto] })
  listarWebhooks(@Acceso() { empresaId }: ContextoAcceso): Promise<Webhook[]> {
    return this.webhooks.listar(empresaId);
  }

  @Post('webhooks')
  @Requiere('configuracion', 'editar')
  @ApiCreatedResponse()
  crearWebhook(
    @Acceso() acceso: ContextoAcceso,
    @Body() datos: WebhookDto,
    @Req() peticion: Peticion,
  ): Promise<{ id: string; secreto: string }> {
    return this.webhooks.crear(acceso, datos, origenDe(peticion));
  }

  @Put('webhooks/:id')
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  @ApiNoContentResponse()
  editarWebhook(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('webhook') id: string,
    @Body() { version, ...datos }: WebhookEdicionDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.webhooks.editar(acceso, id, version, datos, origenDe(peticion));
  }

  @Post('webhooks/:id/secreto')
  @HttpCode(200)
  @Requiere('configuracion', 'editar')
  @ApiOkResponse()
  cambiarSecreto(
    @Acceso() acceso: ContextoAcceso,
    @IdRuta('webhook') id: string,
    @Req() peticion: Peticion,
  ): Promise<{ secreto: string }> {
    return this.webhooks.cambiarSecreto(acceso, id, origenDe(peticion));
  }

  @Get('entregas')
  @Requiere('configuracion', 'editar')
  @RespuestaPaginada(EntregaDto)
  entregas(
    @Acceso() { empresaId }: ContextoAcceso,
    @Query() consulta: ConsultaPaginada,
  ): Promise<Pagina<Omit<Entrega, 'cuerpo'>>> {
    return this.webhooks.entregas(empresaId, consulta);
  }

  @Get('registro')
  @Requiere('configuracion', 'editar')
  @RespuestaPaginada(RegistroDto)
  registro(
    @Acceso() { empresaId }: ContextoAcceso,
    @Query() { pagina, tamano, ...filtro }: CriteriosRegistroDto,
  ): Promise<Pagina<Registrada>> {
    return this.bitacora.consultar(empresaId, filtro, { pagina, tamano });
  }
}
