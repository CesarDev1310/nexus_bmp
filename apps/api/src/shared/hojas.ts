/** Exportación a CSV y XLSX (HU-042 y sección 2.2). */
import { strToU8, zipSync } from 'fflate';

/** Los números se escriben como números; los textos nunca se interpretan como fórmulas. */
export type Celda = string | number | null;

/** Sección 2.2: neutraliza lo que una hoja de cálculo tomaría por fórmula. */
export function neutralizar(texto: string): string {
  return /^[=+\-@\t\r]/.test(texto) ? `'${texto}` : texto;
}

export function csv(filas: Celda[][]): Buffer {
  const celda = (valor: Celda): string => {
    if (valor === null) return '';
    if (typeof valor === 'number') return String(valor);
    const texto = neutralizar(valor);
    return /[",\r\n;]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
  };
  const cuerpo = filas.map((fila) => fila.map(celda).join(',')).join('\r\n');
  // La marca de orden hace que Excel lo lea como UTF-8.
  return Buffer.from(`${String.fromCharCode(0xfeff)}${cuerpo}\r\n`, 'utf8');
}

const escapar = (texto: string): string =>
  texto
    // Caracteres que XML no admite.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const RELACIONES = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PAQUETE = 'http://schemas.openxmlformats.org/package/2006';

export function xlsx(filas: Celda[][], hoja = 'Datos'): Buffer {
  const celda = (valor: Celda): string => {
    if (valor === null) return '<c/>';
    if (typeof valor === 'number') return `<c><v>${valor}</v></c>`;
    const texto = escapar(neutralizar(valor));
    return `<c t="inlineStr"><is><t xml:space="preserve">${texto}</t></is></c>`;
  };
  const datos = filas.map((fila) => `<row>${fila.map(celda).join('')}</row>`).join('');

  const archivos: Record<string, string> = {
    '[Content_Types].xml':
      `${XML}<Types xmlns="${PAQUETE}/content-types">` +
      '<Default Extension="rels" ' +
      'ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType=' +
      '"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType=' +
      '"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '</Types>',
    '_rels/.rels':
      `${XML}<Relationships xmlns="${PAQUETE}/relationships">` +
      `<Relationship Id="rId1" Type="${RELACIONES}/officeDocument" Target="xl/workbook.xml"/>` +
      '</Relationships>',
    'xl/workbook.xml':
      `${XML}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ` +
      `xmlns:r="${RELACIONES}"><sheets>` +
      `<sheet name="${escapar(hoja)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels':
      `${XML}<Relationships xmlns="${PAQUETE}/relationships">` +
      `<Relationship Id="rId1" Type="${RELACIONES}/worksheet" Target="worksheets/sheet1.xml"/>` +
      '</Relationships>',
    'xl/worksheets/sheet1.xml':
      `${XML}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      `<sheetData>${datos}</sheetData></worksheet>`,
  };

  return Buffer.from(
    zipSync(Object.fromEntries(Object.entries(archivos).map(([n, t]) => [n, strToU8(t)]))),
  );
}
