/** Reconocimiento de archivos por su contenido, nunca por el nombre ni el tipo declarado. */

/** Lo que entrega multer en memoria. */
export interface ArchivoSubido {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

export type TipoImagen = 'image/png' | 'image/jpeg';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff]);

export function tipoDeImagen(contenido: Buffer): TipoImagen | null {
  if (contenido.subarray(0, PNG.length).equals(PNG)) return 'image/png';
  if (contenido.subarray(0, JPEG.length).equals(JPEG)) return 'image/jpeg';
  return null;
}
