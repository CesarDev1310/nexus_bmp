// Repite el respaldo cada 15 minutos (HU-074 CA1, RPO de 1 h). Para la demostración y el
// desarrollo; en producción lo programa el servidor (cron, tarea programada o el orquestador).
// `--cada <minutos>` cambia el intervalo. Ctrl+C lo detiene.
import { respaldar } from './crear.mjs';

const indice = process.argv.indexOf('--cada');
const minutos = indice === -1 ? 15 : Number(process.argv[indice + 1]);
if (!Number.isFinite(minutos) || minutos < 1) throw new Error('--cada espera minutos enteros.');

let enCurso = false;
async function vuelta() {
  if (enCurso) return;
  enCurso = true;
  try {
    const resumen = await respaldar();
    console.log(`${new Date().toISOString()} respaldo correcto ${JSON.stringify(resumen)}`);
  } catch (error) {
    console.error(`${new Date().toISOString()} respaldo fallido: ${error.message}`);
  } finally {
    enCurso = false;
  }
}

console.log(`Respaldo programado cada ${minutos} min.`);
await vuelta();
setInterval(vuelta, minutos * 60_000);
