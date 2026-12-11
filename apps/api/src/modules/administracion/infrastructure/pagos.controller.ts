import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Put,
  type RawBodyRequest,
  Req,
  Res,
  NotFoundException,
} from '@nestjs/common';
import {
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';
import type { Response } from 'express';
import { CONFIGURACION, type Configuracion } from '../../../shared/configuracion';
import { ErrorApi } from '../../../shared/errores';
import { AutenticaConCredencial, origenDe, type Peticion } from '../../../shared/peticion';
import { Reloj } from '../../../shared/reloj';
import { Acceso, type ContextoAcceso, Requiere } from '../../accesos';
import { Publico } from '../../identidad';
import {
  type EstadoPagos,
  PagosService,
  type ResultadoWebhook,
} from '../application/pagos.service';
import { PasarelaPagos } from '../application/pasarela-pagos';
import { PasarelaSimulada, RUTA_SIMULADOR } from './pasarela-simulada';
import { Inject } from '@nestjs/common';
import { IsOptional, IsString, MaxLength } from 'class-validator';

class InicioPagoDto {
  @ApiProperty({ description: 'Guardar la referencia de cobro que entrega el proveedor.' })
  @IsBoolean()
  guardarMetodo!: boolean;
}

class RenovacionAutomaticaDto {
  @ApiProperty()
  @IsBoolean()
  activar!: boolean;
}

class SesionPagoDto {
  @ApiProperty() pagoId!: string;
  @ApiProperty({ description: 'Página del proveedor donde se captura la tarjeta.' })
  urlPago!: string;
}

class EstadoPagosDto implements EstadoPagos {
  @ApiProperty() disponible!: boolean;
  @ApiProperty() demostracion!: boolean;
  @ApiProperty({ nullable: true, type: Object }) suscripcion!: EstadoPagos['suscripcion'];
  @ApiProperty({ nullable: true, type: Object }) precio!: EstadoPagos['precio'];
  @ApiProperty() puedePagar!: boolean;
  @ApiProperty({ nullable: true, type: String }) motivo!: string | null;
  @ApiProperty({ nullable: true, type: Object }) metodo!: EstadoPagos['metodo'];
  @ApiProperty() renovacionAutomatica!: boolean;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' }) graciaHasta!: Date | null;
  @ApiProperty({ type: [Object] }) pagos!: EstadoPagos['pagos'];
}

/** HU-071: la empresa paga su plan y administra el método guardado. */
@ApiTags('pagos')
@Controller('empresa/plan/pagos')
export class PagosController {
  constructor(private readonly pagos: PagosService) {}

  @Get()
  @Requiere('configuracion', 'consultar')
  @ApiOkResponse({ type: EstadoPagosDto })
  estado(@Acceso() acceso: ContextoAcceso): Promise<EstadoPagos> {
    return this.pagos.estado(acceso);
  }

  @Post()
  @HttpCode(201)
  @Requiere('configuracion', 'editar')
  @ApiCreatedResponse({ type: SesionPagoDto })
  iniciar(
    @Acceso() acceso: ContextoAcceso,
    @Body() { guardarMetodo }: InicioPagoDto,
    @Req() peticion: Peticion,
  ): Promise<{ pagoId: string; urlPago: string }> {
    return this.pagos.iniciar(acceso, guardarMetodo, origenDe(peticion));
  }

  @Put('renovacion-automatica')
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  @ApiNoContentResponse()
  renovacion(
    @Acceso() acceso: ContextoAcceso,
    @Body() { activar }: RenovacionAutomaticaDto,
    @Req() peticion: Peticion,
  ): Promise<void> {
    return this.pagos.fijarRenovacionAutomatica(acceso, activar, origenDe(peticion));
  }

  @Put('metodo/quitar')
  @HttpCode(204)
  @Requiere('configuracion', 'editar')
  @ApiNoContentResponse()
  quitar(@Acceso() acceso: ContextoAcceso, @Req() peticion: Peticion): Promise<void> {
    return this.pagos.quitarMetodo(acceso, origenDe(peticion));
  }
}

/**
 * CA2: el proveedor llama sin sesión. No hay cookie ni CSRF que verificar: la autenticidad la da la
 * firma del cuerpo, que se calcula sobre los bytes recibidos.
 */
@ApiTags('pagos')
@Controller('pagos/webhooks')
@Publico()
@AutenticaConCredencial()
export class WebhookPagosController {
  constructor(private readonly pagos: PagosService) {}

  @Post(':proveedor')
  @HttpCode(200)
  @ApiOkResponse({ description: 'procesado, duplicado o ignorado' })
  async recibir(
    @Param('proveedor') proveedor: string,
    @Req() peticion: RawBodyRequest<Peticion>,
    @Headers('x-nexus-firma') firma: string | undefined,
  ): Promise<{ resultado: ResultadoWebhook }> {
    if (!peticion.rawBody)
      throw new ErrorApi(400, 'FIRMA_INVALIDA', 'No se pudo verificar el evento.');
    return {
      resultado: await this.pagos.recibirWebhook(
        proveedor,
        peticion.rawBody,
        firma,
        origenDe(peticion),
      ),
    };
  }
}

class ResolucionDto {
  @IsString()
  @IsOptional()
  @MaxLength(30)
  tarjeta?: string;
}

const escapar = (t: string): string => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Página del proveedor simulado (solo fuera de producción). La tarjeta se escribe aquí, no en
 * NEXUS: esta página la recibe y solo avisa el resultado por webhook firmado.
 */
@ApiTags('pagos')
@Controller('pagos/simulador')
@Publico()
@AutenticaConCredencial()
export class SimuladorPagosController {
  constructor(
    private readonly pasarela: PasarelaPagos,
    private readonly pagos: PagosService,
    private readonly reloj: Reloj,
    @Inject(CONFIGURACION) private readonly configuracion: Configuracion,
  ) {}

  @Get(':sesion')
  @ApiOkResponse({ description: 'Página HTML de pago de demostración' })
  pagina(@Param('sesion') sesion: string, @Res() respuesta: Response): void {
    const datos = this.simulada().abrirSesion(sesion);
    if (!datos) throw new NotFoundException();
    const monto = `${escapar(datos.moneda)} ${datos.monto.toFixed(2)}`;
    respuesta
      .type('html')
      .setHeader(
        'Content-Security-Policy',
        "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'",
      ).send(`<!doctype html><html lang="es"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Pasarela de demostración</title>
<style>body{font-family:system-ui;max-width:26rem;margin:2rem auto;padding:0 1rem;color:#1f2937}
label{display:block;margin:1rem 0 .25rem;font-weight:600}input{width:100%;padding:.6rem;font-size:1rem;border:1px solid #6b7280;border-radius:.375rem;box-sizing:border-box}
button{margin-top:1.25rem;width:100%;padding:.75rem;font-size:1rem;background:#1d4ed8;color:#fff;border:0;border-radius:.375rem}
.aviso{background:#fef3c7;border:1px solid #b45309;padding:.5rem .75rem;border-radius:.375rem;font-size:.9rem}</style>
<main><p class="aviso">Pasarela de demostración: no se realiza ningún cobro real.</p>
<h1>Pagar ${monto}</h1><p>${escapar(datos.descripcion)}</p>
<form method="post" action="${RUTA_SIMULADOR}/${escapar(sesion)}">
<label for="tarjeta">Número de tarjeta de prueba</label>
<input id="tarjeta" name="tarjeta" inputmode="numeric" autocomplete="off" value="4242 4242 4242 4242">
<p>Use 4000 0000 0000 0002 para simular un rechazo.</p>
<button type="submit">Pagar ${monto}</button></form></main></html>`);
  }

  @Post(':sesion')
  @ApiConsumes('application/x-www-form-urlencoded')
  @ApiBody({ type: ResolucionDto })
  async resolver(
    @Param('sesion') sesion: string,
    @Body() { tarjeta }: ResolucionDto,
    @Req() peticion: Peticion,
    @Res() respuesta: Response,
  ): Promise<void> {
    const simulada = this.simulada();
    const datos = simulada.abrirSesion(sesion);
    if (!datos) throw new NotFoundException();
    // Solo se usa para decidir el resultado; no se guarda ni se reenvía el número.
    const digitos = (tarjeta ?? '').replace(/\D/g, '');
    const rechazada = digitos.endsWith('0002');
    const terminacion = digitos.slice(-4).padStart(4, '•');
    const { cuerpo, firma } = simulada.emitir(
      rechazada
        ? { tipo: 'pago.fallido', sesionExterna: sesion, metodo: null, error: 'tarjeta_rechazada' }
        : {
            tipo: 'pago.exitoso',
            sesionExterna: sesion,
            metodo: {
              referencia: `sim_ok_${sesion.slice(-12)}`,
              etiqueta: `Tarjeta de prueba •••• ${terminacion}`,
            },
            error: null,
          },
      this.reloj.ahora(),
    );
    await this.pagos.recibirWebhook('simulado', cuerpo, firma, origenDe(peticion));
    respuesta.redirect(
      303,
      `${this.configuracion.urlWeb}${datos.retorno}?pago=${rechazada ? 'fallido' : 'ok'}`,
    );
  }

  private simulada(): PasarelaSimulada {
    if (!(this.pasarela instanceof PasarelaSimulada)) throw new NotFoundException();
    return this.pasarela;
  }
}
