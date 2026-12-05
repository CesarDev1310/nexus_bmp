import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';
import { GeneradorPdf, type OrdenImpresa } from '../application/impresion';

const MARGEN = 40;
/** Ancho útil de una hoja A4 con esos márgenes. */
const ANCHO = 515;

const COLUMNAS = [
  { titulo: 'N.º', ancho: 28, alineacion: 'left' },
  { titulo: 'Descripción', ancho: 197, alineacion: 'left' },
  { titulo: 'Unidad', ancho: 56, alineacion: 'left' },
  { titulo: 'Cantidad', ancho: 56, alineacion: 'right' },
  { titulo: 'Precio', ancho: 66, alineacion: 'right' },
  { titulo: 'Imp. %', ancho: 40, alineacion: 'right' },
  { titulo: 'Total', ancho: 72, alineacion: 'right' },
] as const;

@Injectable()
export class GeneradorPdfKit extends GeneradorPdf {
  orden(datos: OrdenImpresa): Promise<Buffer> {
    const doc = new PDFDocument({
      size: 'A4',
      margin: MARGEN,
      info: { Title: `Orden de compra ${datos.codigo}` },
    });
    const partes: Buffer[] = [];
    const listo = new Promise<Buffer>((resolver, rechazar) => {
      doc.on('data', (parte: Buffer) => partes.push(parte));
      doc.on('end', () => resolver(Buffer.concat(partes)));
      doc.on('error', rechazar);
    });

    const { empresa, proveedor } = datos;
    doc.font('Helvetica-Bold').fontSize(12).text(empresa.razonSocial);
    doc.font('Helvetica').fontSize(9);
    doc.text(`${empresa.identificador} · ${empresa.direccion}`).text(empresa.correo);
    doc.moveDown();
    doc.font('Helvetica-Bold').fontSize(16).text(`Orden de compra ${datos.codigo}`);
    doc.font('Helvetica').fontSize(9);
    doc.text(`Estado: ${datos.estado}`);
    doc.text(`Fecha: ${datos.fecha} · Solicitud de compra: ${datos.solicitud}`);
    doc.moveDown();
    doc.font('Helvetica-Bold').text('Proveedor');
    doc.font('Helvetica').text(`${proveedor.razonSocial} (${proveedor.identificador})`);
    doc.text(proveedor.contacto);
    doc.text(`Condiciones de pago: ${proveedor.condicionesPago}`);
    doc.moveDown();

    const fila = (valores: readonly string[], negrita = false) => {
      doc.font(negrita ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);
      const alto = Math.max(
        ...valores.map((v, i) => doc.heightOfString(v, { width: COLUMNAS[i].ancho - 4 })),
      );
      if (doc.y + alto > doc.page.height - MARGEN) doc.addPage();
      const y = doc.y;
      let x = MARGEN;
      valores.forEach((valor, i) => {
        const { ancho, alineacion } = COLUMNAS[i];
        doc.text(valor, x, y, { width: ancho - 4, align: alineacion });
        x += ancho;
      });
      doc.x = MARGEN;
      doc.y = y + alto + 4;
    };
    const raya = () => {
      doc
        .moveTo(MARGEN, doc.y)
        .lineTo(MARGEN + ANCHO, doc.y)
        .lineWidth(0.5)
        .stroke();
      doc.y += 4;
    };

    fila(
      COLUMNAS.map((c) => c.titulo),
      true,
    );
    raya();
    for (const l of datos.lineas) {
      fila([String(l.numero), l.descripcion, l.unidad, l.cantidad, l.precio, l.tasa, l.total]);
    }
    raya();
    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .text(`Total: ${datos.moneda} ${datos.total}`, MARGEN, doc.y, {
        width: ANCHO,
        align: 'right',
      });
    if (datos.observaciones) {
      doc.moveDown();
      doc.font('Helvetica-Bold').fontSize(9).text('Observaciones', { align: 'left' });
      doc.font('Helvetica').text(datos.observaciones);
    }
    doc.end();
    return listo;
  }
}
