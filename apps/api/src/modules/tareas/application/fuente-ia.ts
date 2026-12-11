/** HU-044: las tareas que la persona puede ver. */
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { RecursoNoEncontrado } from '../../../shared/errores';
import {
  type Fragmento,
  type FuenteIA,
  FuentesIA,
  porPalabras,
  textoParaContexto,
} from '../../../shared/ia';
import type { ContextoAcceso } from '../../accesos';
import { type DetalleTarea, TareasService, type VistaTarea } from './tareas.service';

const fragmento = (t: VistaTarea | DetalleTarea): Fragmento => ({
  tipo: 'tarea',
  id: t.id,
  titulo: textoParaContexto(t.titulo, 150),
  texto: textoParaContexto(
    [
      `Estado: ${t.estado}`,
      `Prioridad: ${t.prioridad}`,
      `Vence el ${t.fechaLimite}${t.vencida ? ' (vencida)' : ''}`,
      t.responsable ? `Responsable: ${t.responsable.nombre}` : null,
      t.area ? `Área: ${t.area.nombre}` : null,
      t.descripcion ? `Descripción: ${t.descripcion}` : null,
      'comentarios' in t && t.comentarios.length > 0
        ? `Comentarios: ${t.comentarios
            .slice(-4)
            .map((c) => `${c.autor.nombre}: "${textoParaContexto(c.texto, 150)}"`)
            .join('; ')}`
        : null,
    ]
      .filter(Boolean)
      .join('. '),
    900,
  ),
  enlace: `/tareas/${t.id}`,
});

@Injectable()
export class FuenteTareasIA implements FuenteIA<ContextoAcceso>, OnModuleInit {
  readonly tipo = 'tarea' as const;
  readonly modulo = 'tareas';

  constructor(
    private readonly tareas: TareasService,
    private readonly fuentes: FuentesIA,
  ) {}

  onModuleInit(): void {
    this.fuentes.registrar(this);
  }

  async buscar(acceso: ContextoAcceso, palabras: string[], limite: number): Promise<Fragmento[]> {
    const filas = await porPalabras(
      palabras,
      async (buscar) =>
        (await this.tareas.listar(acceso, { buscar }, { pagina: 1, tamano: limite })).elementos,
    );
    return filas.map(fragmento);
  }

  async leer(acceso: ContextoAcceso, id: string): Promise<Fragmento | null> {
    try {
      return fragmento(await this.tareas.detalle(acceso, id));
    } catch (error) {
      if (error instanceof RecursoNoEncontrado) return null;
      throw error;
    }
  }
}
