/** HU-044: las solicitudes que la persona puede ver, ofrecidas al asistente como lectura. */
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
import { ConsultasService, type ElementoLista } from './consultas.service';

const dia = (fecha: Date | null): string =>
  fecha ? fecha.toISOString().slice(0, 10) : 'sin fecha';

const resumen = (s: ElementoLista): Fragmento => ({
  tipo: 'solicitud',
  id: s.id,
  titulo: `${s.codigo ?? 'Borrador'}: ${textoParaContexto(s.asunto, 150)}`,
  texto: textoParaContexto(
    [
      `Tipo: ${s.tipo.nombre}`,
      `Estado: ${s.estado}`,
      `Solicitante: ${s.solicitante.nombre}`,
      s.area ? `Área: ${s.area.nombre}` : null,
      s.importe ? `Importe: ${s.importe} ${s.moneda ?? ''}` : null,
      `Enviada: ${dia(s.fechaEnvio)}`,
    ]
      .filter(Boolean)
      .join('. '),
  ),
  enlace: `/solicitudes/${s.id}`,
});

@Injectable()
export class FuenteSolicitudesIA implements FuenteIA<ContextoAcceso>, OnModuleInit {
  readonly tipo = 'solicitud' as const;
  readonly modulo = 'solicitudes';

  constructor(
    private readonly consultas: ConsultasService,
    private readonly fuentes: FuentesIA,
  ) {}

  onModuleInit(): void {
    this.fuentes.registrar(this);
  }

  async buscar(acceso: ContextoAcceso, palabras: string[], limite: number): Promise<Fragmento[]> {
    const filas = await porPalabras(
      palabras,
      async (buscar) =>
        (await this.consultas.listar(acceso, { buscar }, 'reciente', { pagina: 1, tamano: limite }))
          .elementos,
    );
    return filas.map(resumen);
  }

  async leer(acceso: ContextoAcceso, id: string): Promise<Fragmento | null> {
    try {
      const d = await this.consultas.detalle(acceso, id);
      const campos = d.formulario.campos.flatMap((campo) => {
        const valor = d.valores[campo.id];
        return typeof valor === 'string' || typeof valor === 'number'
          ? [`${campo.etiqueta}: ${textoParaContexto(String(valor), 300)}`]
          : [];
      });
      const historia = d.eventos
        .slice(-6)
        .map((e) =>
          [e.tipo, e.usuario?.nombre, e.comentario && `"${textoParaContexto(e.comentario, 200)}"`]
            .filter(Boolean)
            .join(' '),
        );
      return {
        tipo: 'solicitud',
        id: d.id,
        titulo: `${d.codigo ?? 'Borrador'}: ${textoParaContexto(d.asunto, 150)}`,
        texto: textoParaContexto(
          [
            `Tipo: ${d.tipo.nombre}`,
            `Estado: ${d.estado}`,
            `Solicitante: ${d.solicitante.nombre}`,
            d.area ? `Área: ${d.area.nombre}` : null,
            d.importe ? `Importe: ${d.importe} ${d.moneda ?? ''}` : null,
            ...campos,
            d.etapa ? `Etapa ${d.etapa.numero} de ${d.etapa.total}` : null,
            historia.length > 0 ? `Historial: ${historia.join('; ')}` : null,
          ]
            .filter(Boolean)
            .join('. '),
          1800,
        ),
        enlace: `/solicitudes/${d.id}`,
      };
    } catch (error) {
      if (error instanceof RecursoNoEncontrado) return null;
      throw error;
    }
  }
}
