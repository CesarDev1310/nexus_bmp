import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { GeneradorPdfTendencias, type TendenciasImpresas } from '../application/impresion';

const MARGEN = 40;
const ALTO_FILA = 14;
/** Columnas de una hoja A4: periodo, barra y cifra. */
const PERIODO = 80;
const BARRA = 300;
const CIFRA = 115;

@Injectable()
export class GeneradorPdfTendenciasKit extends GeneradorPdfTendencias {
  generar(datos: TendenciasImpresas): Promise<Buffer> {
    const doc = new PDFDocument({
      size: 'A4',
      margin: MARGEN,
      info: { Title: 'Tendencias', Author: datos.autor },
    });
    const partes: Buffer[] = [];
    const listo = new Promise<Buffer>((resolver, rechazar) => {
      doc.on('data', (parte: Buffer) => partes.push(parte));
      doc.on('end', () => resolver(Buffer.concat(partes)));
      doc.on('error', rechazar);
    });
    const entra = (alto: number) => {
      if (doc.y + alto > doc.page.height - MARGEN) doc.addPage();
    };

    doc.font('Helvetica-Bold').fontSize(12).text(datos.empresa);
    doc.fontSize(16).text('Tendencias');
    doc.font('Helvetica').fontSize(9);
    doc.text(`Generado el ${datos.generado} por ${datos.autor}`);
    for (const filtro of datos.filtros) doc.text(filtro);

    for (const serie of datos.series) {
      doc.moveDown();
      // El título nunca queda solo al pie de una hoja.
      entra(ALTO_FILA * 4);
      doc.font('Helvetica-Bold').fontSize(11).text(serie.titulo, MARGEN, doc.y);
      doc.font('Helvetica').fontSize(8);
      const mayor = Math.max(0, ...serie.valores.map((v) => v ?? 0));
      datos.periodos.forEach((periodo, i) => {
        entra(ALTO_FILA);
        const y = doc.y;
        doc.text(periodo, MARGEN, y + 2, { width: PERIODO, lineBreak: false });
        const largo = mayor === 0 ? 0 : ((serie.valores[i] ?? 0) / mayor) * (BARRA - 10);
        if (largo > 0) doc.rect(MARGEN + PERIODO, y + 1, largo, 8).fill('#1d4ed8');
        doc.fillColor('black').text(serie.textos[i], MARGEN + PERIODO + BARRA, y + 2, {
          width: CIFRA,
          align: 'right',
          lineBreak: false,
        });
        doc.x = MARGEN;
        doc.y = y + ALTO_FILA;
      });
    }
    if (datos.series.length === 0) {
      doc.moveDown().text('No hay series disponibles para sus permisos.');
    }
    doc.end();
    return listo;
  }
}
