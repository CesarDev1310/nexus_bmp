import { Controller, Get, Res } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiProperty,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { Almacen } from '../../../shared/almacen';
import { TenantDb } from '../../../shared/base-de-datos';
import { Publico } from '../../identidad';

type Estado = 'ok' | 'error';

export class ComponentesDto {
  @ApiProperty({ enum: ['ok', 'error'] }) baseDeDatos!: Estado;
  @ApiProperty({ enum: ['ok', 'error'] }) almacenamiento!: Estado;
}

export class SaludDto {
  @ApiProperty({ enum: ['ok', 'error'] }) estado!: Estado;
  @ApiProperty({ type: ComponentesDto }) componentes!: ComponentesDto;
}

const probar = (comprobacion: Promise<void>): Promise<Estado> =>
  comprobacion.then(
    () => 'ok' as const,
    () => 'error' as const,
  );

@ApiTags('operacion')
@Controller('health')
export class SaludController {
  constructor(
    private readonly db: TenantDb,
    private readonly almacen: Almacen,
  ) {}

  /** HU-075 CA4: 503 indicando el componente caído, sin detalles internos. */
  @Publico()
  @Get()
  @ApiOkResponse({ type: SaludDto })
  @ApiServiceUnavailableResponse({ type: SaludDto })
  async ver(@Res({ passthrough: true }) respuesta: Response): Promise<SaludDto> {
    const [baseDeDatos, almacenamiento] = await Promise.all([
      probar(this.db.comprobar()),
      probar(this.almacen.comprobar()),
    ]);
    const estado = baseDeDatos === 'ok' && almacenamiento === 'ok' ? 'ok' : 'error';
    if (estado === 'error') respuesta.status(503);
    return { estado, componentes: { baseDeDatos, almacenamiento } };
  }
}
