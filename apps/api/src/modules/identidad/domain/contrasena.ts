/** Política de D-08: de 12 a 128 caracteres y que no esté entre las comprometidas conocidas. */
export const LARGO_MINIMO = 12;
export const LARGO_MAXIMO = 128;

/**
 * Contraseñas de 12 caracteres o más que encabezan las filtraciones públicas. Operación puede
 * ampliar la lista con un archivo (`PASSWORDS_COMPROMETIDAS_ARCHIVO`). No se consulta ningún
 * servicio externo.
 */
export const COMPROMETIDAS_BASE = [
  '000000000000',
  '111111111111',
  '123123123123',
  '123456123456',
  '123456654321',
  '123456789012',
  '1234567890123',
  '123456789abc',
  '1q2w3e4r5t6y',
  '1qaz2wsx3edc',
  'abc123456789',
  'abcdefghijkl',
  'administrador1',
  'administrator',
  'changeme1234',
  'contraseña123',
  'contrasena123',
  'contrasena1234',
  'iloveyou1234',
  'letmein123456',
  'password1234',
  'password12345',
  'password123456',
  'password1234567',
  'passwordpassword',
  'passw0rd1234',
  'p@ssw0rd1234',
  'q1w2e3r4t5y6',
  'qwerty123456',
  'qwertyuiop12',
  'qwertyuiop123',
  'qwertyuiopas',
  'sunshine1234',
  'superman1234',
  'trustno1trustno1',
  'welcome123456',
] as const;

export function motivoDeContrasenaInvalida(
  password: string,
  comprometidas: ReadonlySet<string>,
): string | null {
  const largo = [...password].length;
  if (largo < LARGO_MINIMO) return `Use al menos ${LARGO_MINIMO} caracteres.`;
  if (largo > LARGO_MAXIMO) return `Use como máximo ${LARGO_MAXIMO} caracteres.`;
  if (comprometidas.has(password.toLowerCase())) {
    return 'Esa contraseña aparece en filtraciones conocidas. Elija otra.';
  }
  return null;
}
