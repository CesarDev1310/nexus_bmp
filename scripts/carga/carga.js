// Prueba de carga con k6 (HU-076, TC-034). Requiere la base `nexus_carga` (seeds/carga.ts) y una
// API apuntando a ella. Variables: BASE_URL, CLAVE, USUARIOS (500), RAMPA (2m), DURACION (30m).
// Ver docs/procedimientos.md.
import http from 'k6/http';
import exec from 'k6/execution';
import { check, sleep } from 'k6';

const API = `${__ENV.BASE_URL || 'http://host.docker.internal:3002'}/api/v1`;
const ORIGEN = __ENV.ORIGEN || 'http://localhost:4200';
const USUARIOS = Number(__ENV.USUARIOS || 500);
// Pausa entre acciones. Por debajo de 5 s la conexión se reutiliza: reabrirlas sin parar satura
// el puente de red de Docker y mide al generador, no a la API.
const PAUSA_MIN = Number(__ENV.PAUSA_MIN || 3);
const PAUSA_MAX = Number(__ENV.PAUSA_MAX || 4.5);
const OPERACIONES = ['listado', 'detalle', 'crear', 'envio', 'decision'];

export const options = {
  scenarios: {
    uso: {
      executor: 'ramping-vus',
      stages: [
        { duration: __ENV.RAMPA || '2m', target: USUARIOS },
        { duration: __ENV.DURACION || '30m', target: USUARIOS },
      ],
      gracefulStop: '30s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.02'],
    checks: ['rate>0.98'],
    ...Object.fromEntries(
      OPERACIONES.map((op) => [`http_req_duration{op:${op}}`, ['p(95)<=3000']]),
    ),
  },
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max', 'count'],
};

// Estado de cada usuario virtual: 100 empresas con un jefe y cuatro personas de su área.
let sesion = null;
let tipoId = null;

function quien() {
  const i = exec.vu.idInTest - 1;
  // De cada cinco usuarios virtuales, uno es jefe: así cualquier cantidad mezcla ambos perfiles.
  const empresa = (Math.floor(i / 5) % 100) + 1;
  const turno = i % 5;
  const area = (empresa % 10) + 1;
  return {
    correo: `u${area + 10 * turno}@e${empresa}.carga.test`,
    jefe: turno === 0,
    ip: `10.${Math.floor(i / 250)}.${i % 250}.1`,
  };
}

function cabeceras(extra) {
  const cookies = sesion ? `nx_acceso=${sesion.acceso}; nx_refresco=${sesion.refresco}` : '';
  return {
    'Content-Type': 'application/json',
    'X-Nexus-CSRF': '1',
    'X-Forwarded-For': quien().ip,
    Origin: ORIGEN,
    Cookie: cookies,
    ...extra,
  };
}

function guardarSesion(res) {
  const acceso = res.cookies['nx_acceso'];
  const refresco = res.cookies['nx_refresco'];
  if (!acceso || !refresco) return false;
  sesion = { acceso: acceso[0].value, refresco: refresco[0].value, desde: Date.now() };
  return true;
}

function pedir(metodo, ruta, op, cuerpo, extra) {
  const res = http.request(metodo, `${API}${ruta}`, cuerpo ? JSON.stringify(cuerpo) : null, {
    headers: cabeceras(extra),
    tags: { op, name: `${metodo} ${op}` },
  });
  check(res, { [`${op} responde bien`]: (r) => r.status >= 200 && r.status < 300 });
  if (res.status === 401) sesion = null;
  return res;
}

function ingresar() {
  const res = pedir('POST', '/auth/login', 'ingreso', {
    correo: quien().correo,
    password: __ENV.CLAVE,
  });
  return guardarSesion(res);
}

const alAzar = (lista) => lista[Math.floor(Math.random() * lista.length)];

function revisar() {
  const bandeja = quien().jefe ? '&bandeja=por_aprobar' : '';
  const res = pedir('GET', `/solicitudes?pagina=1${bandeja}`, 'listado');
  if (res.status !== 200) return;
  const elementos = res.json('elementos');
  if (!elementos.length) return;
  const elegida = alAzar(elementos);
  const detalle = pedir('GET', `/solicitudes/${elegida.id}`, 'detalle');
  if (detalle.status !== 200 || !quien().jefe) return;
  if (detalle.json('estado') === 'En revisión') {
    sleep(2);
    pedir('POST', `/solicitudes/${elegida.id}/aprobar`, 'decision', {
      version: detalle.json('version'),
    });
  }
}

function solicitar() {
  if (!tipoId) {
    const tipos = pedir('GET', '/tipos-solicitud', 'tipos');
    if (tipos.status !== 200) return;
    tipoId = tipos.json('elementos')[0].id;
  }
  const clave = `${exec.vu.idInTest}-${exec.vu.iterationInInstance}`;
  const creada = pedir(
    'POST',
    '/solicitudes',
    'crear',
    {
      tipoId,
      asunto: `Compra de carga ${clave}`,
      valores: { monto: { monto: '250.00', moneda: 'PEN', tipoCambio: null } },
    },
    { 'Idempotency-Key': `crear-${clave}` },
  );
  if (creada.status !== 201) return;
  sleep(2);
  pedir(
    'POST',
    `/solicitudes/${creada.json('id')}/enviar`,
    'envio',
    { version: 1 },
    { 'Idempotency-Key': `enviar-${clave}` },
  );
}

export default function () {
  if (!sesion && !ingresar()) {
    sleep(10);
    return;
  }
  // El acceso dura 15 minutos: se renueva antes de que venza.
  if (Date.now() - sesion.desde > 13 * 60 * 1000) {
    guardarSesion(pedir('POST', '/auth/refresh', 'renovacion'));
  }
  if (!quien().jefe && Math.random() < 0.15) solicitar();
  else revisar();
  sleep(PAUSA_MIN + Math.random() * (PAUSA_MAX - PAUSA_MIN));
}
