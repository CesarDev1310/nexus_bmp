/** D-11 y HU-034: formatos admitidos como adjunto, verificados por su contenido. */
import { unzipSync } from 'fflate';
import { tipoDeImagen } from './archivos';

export const MAXIMO_ADJUNTO = 10 * 1024 * 1024;
export const MAXIMO_ADJUNTOS = 10;

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const TIPOS: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  docx: DOCX,
  xlsx: XLSX,
};

const MAXIMO_ENTRADAS = 2000;
const MAXIMO_DESCOMPRIMIDO = 100 * 1024 * 1024;
const EJECUTABLE = /\.(exe|dll|bat|cmd|com|scr|msi|js|vbs|ps1|jar|sh)$/i;

export type Revision = { tipo: string } | { rechazo: string };

const esEjecutable = (contenido: Uint8Array): boolean =>
  // "MZ" (Windows) o ELF.
  (contenido[0] === 0x4d && contenido[1] === 0x5a) ||
  (contenido[0] === 0x7f && contenido[1] === 0x45 && contenido[2] === 0x4c);

/** CA7: sin macros, ActiveX, objetos OLE ni ejecutables incrustados. */
function revisarOffice(contenido: Buffer, carpeta: 'word' | 'xl'): string | null {
  const danado = 'El documento está dañado o no corresponde a su extensión.';
  let total = 0;
  let entradas = 0;
  let archivos: Record<string, Uint8Array>;
  try {
    archivos = unzipSync(contenido, {
      filter: (archivo) => {
        entradas += 1;
        total += archivo.originalSize;
        if (entradas > MAXIMO_ENTRADAS || total > MAXIMO_DESCOMPRIMIDO) {
          throw new Error('demasiado grande');
        }
        return true;
      },
    });
  } catch {
    return danado;
  }
  const nombres = Object.keys(archivos);
  const tiposDeclarados = archivos['[Content_Types].xml'];
  if (!tiposDeclarados || !nombres.some((n) => n.startsWith(`${carpeta}/`))) return danado;

  const prohibido = 'No se admiten documentos con macros ni ejecutables incrustados.';
  if (Buffer.from(tiposDeclarados).toString('utf8').includes('macroEnabled')) return prohibido;
  const peligroso = nombres.some(
    (nombre) =>
      /vbaProject|vbaData|\/activeX\/|\/embeddings\/[^/]*\.bin$/i.test(nombre) ||
      EJECUTABLE.test(nombre) ||
      esEjecutable(archivos[nombre]),
  );
  return peligroso ? prohibido : null;
}

export function revisarDocumento(nombre: string, contenido: Buffer): Revision {
  const extension = /\.([a-z0-9]+)$/i.exec(nombre)?.[1].toLowerCase() ?? '';
  const tipo = TIPOS[extension];
  if (!tipo) return { rechazo: 'Solo se admiten PDF, JPG, PNG, DOCX y XLSX.' };
  if (contenido.length === 0) return { rechazo: 'El archivo está vacío.' };
  if (contenido.length > MAXIMO_ADJUNTO) return { rechazo: 'El archivo supera los 10 MB.' };

  const noCorresponde = { rechazo: 'El contenido no corresponde a la extensión del archivo.' };
  if (extension === 'pdf') {
    return contenido.subarray(0, 5).toString('latin1') === '%PDF-' ? { tipo } : noCorresponde;
  }
  if (tipo.startsWith('image/')) {
    return tipoDeImagen(contenido) === tipo ? { tipo } : noCorresponde;
  }
  if (contenido.subarray(0, 4).toString('latin1') !== 'PK\u0003\u0004') return noCorresponde;
  const rechazo = revisarOffice(contenido, extension === 'docx' ? 'word' : 'xl');
  return rechazo ? { rechazo } : { tipo };
}

/**
 * Nombre que se muestra y se ofrece al descargar. multer entrega los bytes UTF-8 como latin1.
 */
export function nombreSeguro(original: string): string {
  const texto = Buffer.from(original, 'latin1').toString('utf8');
  const base = texto.split(/[\\/]/).pop() ?? '';
  // eslint-disable-next-line no-control-regex
  const limpio = base.replace(/[\u0000-\u001f\u007f"<>:|?*]/g, '_').trim();
  const extension = /\.[a-z0-9]+$/i.exec(limpio)?.[0] ?? '';
  const sin = limpio.slice(0, limpio.length - extension.length);
  return `${[...sin].slice(0, 150 - extension.length).join('') || 'archivo'}${extension}`;
}
