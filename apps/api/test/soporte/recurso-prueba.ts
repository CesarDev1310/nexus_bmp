import { Body, Controller, Get, Module, Param, Post, Req } from '@nestjs/common';
import { IsString } from 'class-validator';
import { sql } from 'kysely';
import { type Accion, AuditoriaService } from '../../src/modules/auditoria';
import { Sesion, type SesionValidada } from '../../src/modules/identidad';
import { TenantDb } from '../../src/shared/base-de-datos';
import { esUuid } from '../../src/shared/clave-tenant';
import { AccesoDenegado, RecursoNoEncontrado } from '../../src/shared/errores';
import { origenDe, type Peticion } from '../../src/shared/peticion';

class RecursoDto {
  @IsString() nombre!: string;
}

/** Recurso ficticio para probar aislamiento y atomicidad. No forma parte del producto. */
@Controller('recursos-prueba')
class RecursoPruebaController {
  constructor(
    private readonly db: TenantDb,
    private readonly auditoria: AuditoriaService,
  ) {}

  @Get('prohibido')
  prohibido(): never {
    throw new AccesoDenegado('recurso_prueba');
  }

  @Get()
  listar(@Sesion() sesion: SesionValidada) {
    return this.db.enEmpresa(sesion.empresaId, async (trx) => {
      const { rows } = await sql`select id, nombre from recurso_prueba`.execute(trx);
      return rows;
    });
  }

  @Get(':id')
  async ver(@Sesion() sesion: SesionValidada, @Param('id') id: string) {
    const fila = esUuid(id)
      ? await this.db.enEmpresa(sesion.empresaId, async (trx) => {
          const { rows } = await sql`
            select id, nombre, estado from recurso_prueba where id = ${id}`.execute(trx);
          return rows[0];
        })
      : undefined;
    if (!fila) throw new RecursoNoEncontrado('recurso_prueba', id);
    return fila;
  }

  @Post()
  crear(@Sesion() sesion: SesionValidada, @Body() datos: RecursoDto) {
    return this.db.enEmpresa(sesion.empresaId, async (trx) => {
      const { rows } = await sql`
        insert into recurso_prueba (empresa_id, nombre)
        values (${sesion.empresaId}, ${datos.nombre}) returning id`.execute(trx);
      return rows[0];
    });
  }

  @Post(':id/aprobar')
  aprobar(@Sesion() sesion: SesionValidada, @Param('id') id: string, @Req() peticion: Peticion) {
    return this.db.enEmpresa(sesion.empresaId, async (trx) => {
      await sql`update recurso_prueba set estado = 'Aprobado' where id = ${id}`.execute(trx);
      await this.auditoria.registrar(
        trx,
        sesion.empresaId,
        {
          usuarioId: sesion.usuarioId,
          accion: 'prueba.aprobar' as Accion,
          entidad: 'recurso_prueba',
          entidadId: id,
          resultado: 'exito',
        },
        origenDe(peticion),
      );
      return { id };
    });
  }
}

@Module({ controllers: [RecursoPruebaController] })
export class RecursoPruebaModule {}
