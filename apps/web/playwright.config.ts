import { existsSync } from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

// En local las claves de prueba están en el .env de la raíz; en CI, en el entorno.
if (existsSync('../../.env')) process.loadEnvFile('../../.env');

// Para no chocar con servidores ya abiertos: E2E_API_PORT=3001 E2E_WEB_PORT=4201.
const puertoApi = Number(process.env['E2E_API_PORT'] ?? 3000);
const puertoWeb = Number(process.env['E2E_WEB_PORT'] ?? 4200);
const web = `http://localhost:${puertoWeb}`;
const propios = puertoApi !== 3000 || puertoWeb !== 4200;

// Requiere la base de datos arriba, migrada y con datos semilla.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: web,
    // PW_CHANNEL=msedge usa el navegador instalado en vez de descargar Chromium.
    channel: process.env['PW_CHANNEL'],
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'escritorio', use: { ...devices['Desktop Chrome'] } },
    {
      name: 'movil-360',
      use: { ...devices['Desktop Chrome'], viewport: { width: 360, height: 740 } },
    },
  ],
  webServer: [
    {
      command: 'npm run start:dev -w apps/api',
      cwd: '../..',
      port: puertoApi,
      env: { API_PORT: String(puertoApi), ALLOWED_ORIGINS: web, APP_URL: web },
      timeout: 120_000,
      reuseExistingServer: !process.env['CI'],
    },
    {
      command: propios
        ? `npm start -w apps/web -- --port ${puertoWeb} --proxy-config proxy.e2e.cjs`
        : 'npm start -w apps/web',
      cwd: '../..',
      port: puertoWeb,
      timeout: 180_000,
      reuseExistingServer: !process.env['CI'],
    },
  ],
});
