/** Bytes como se leen: los pequeños en KB, el resto en MB o GB. */
export function tamanoLegible(bytes: number): string {
  const [valor, unidad] =
    bytes >= 1024 ** 3
      ? [bytes / 1024 ** 3, 'GB']
      : bytes >= 1024 ** 2
        ? [bytes / 1024 ** 2, 'MB']
        : [bytes / 1024, 'KB'];
  return `${new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 }).format(valor)} ${unidad}`;
}
