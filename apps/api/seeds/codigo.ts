// Muestra el código vigente del segundo factor de las cuentas sembradas.
import { codigoDemo, SECRETO_DEMO_BASE32 } from './mfa-demo';

const segundos = 30 - (Math.floor(Date.now() / 1000) % 30);
console.log(`Código: ${codigoDemo()} (vence en ${segundos} s)`);
console.log(`Secreto para una aplicación autenticadora: ${SECRETO_DEMO_BASE32}`);
