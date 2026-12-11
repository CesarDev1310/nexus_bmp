// Simulador de Microsoft 365 y Google Workspace para la demostración (HU-049). Acepta la
// autorización sin pedir credenciales y responde calendario y correo como el proveedor real.
// Úselo con OFICINA_SIMULADOR_URL=http://127.0.0.1:3900 en `.env`.
import { SimuladorOficina } from '../test/soporte/simulador-oficina';

const puerto = Number(process.env.OFICINA_SIMULADOR_PUERTO ?? 3900);

SimuladorOficina.abrir(puerto)
  .then((simulador) => console.log(`Simulador de oficina en ${simulador.url} (Ctrl+C para cerrar)`))
  .catch((error: Error) => {
    console.error(error.message);
    process.exit(1);
  });
