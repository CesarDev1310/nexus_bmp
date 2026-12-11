/** HU-044: los documentos que la persona puede ver. Se leen sus datos, no el contenido de los archivos. */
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
import { DocumentosService, type VistaDocumento } from './documentos.service';

const fragmento = (d: VistaDocumento): Fragmento => ({
  tipo: 'documento',
  id: d.id,
  titulo: textoParaContexto(d.nombre, 150),
  texto: textoParaContexto(
    [
      `Categoría: ${d.categoria}`,
      d.etiquetas.length > 0 ? `Etiquetas: ${d.etiquetas.join(', ')}` : null,
      d.sensible ? 'Documento sensible' : null,
      d.venceEl ? `Vence el ${d.venceEl}` : 'No vence',
      `Versiones: ${d.versiones.length}`,
      `Subido por ${d.creadoPor.nombre} el ${d.fechaCreacion.toISOString().slice(0, 10)}`,
    ]
      .filter(Boolean)
      .join('. '),
  ),
  enlace: `/documentos?id=${d.id}`,
});

@Injectable()
export class FuenteDocumentosIA implements FuenteIA<ContextoAcceso>, OnModuleInit {
  readonly tipo = 'documento' as const;
  readonly modulo = 'documentos';

  constructor(
    private readonly documentos: DocumentosService,
    private readonly fuentes: FuentesIA,
  ) {}

  onModuleInit(): void {
    this.fuentes.registrar(this);
  }

  async buscar(acceso: ContextoAcceso, palabras: string[], limite: number): Promise<Fragmento[]> {
    const filas = await porPalabras(
      palabras,
      async (buscar) =>
        (await this.documentos.listar(acceso, { buscar }, { pagina: 1, tamano: limite })).elementos,
    );
    return filas.map(fragmento);
  }

  async leer(acceso: ContextoAcceso, id: string): Promise<Fragmento | null> {
    try {
      return fragmento(await this.documentos.detalle(acceso, id));
    } catch (error) {
      if (error instanceof RecursoNoEncontrado) return null;
      throw error;
    }
  }
}
