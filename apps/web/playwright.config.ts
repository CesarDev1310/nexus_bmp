import { defineConfig, devices } from '@playwright/test';

// Requiere la base de datos arriba, migrada y con datos semilla.
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: 'http://localhost:4200',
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
      port: 3000,
      timeout: 120_000,
      reuseExistingServer: !process.env['CI'],
    },
    {
      command: 'npm start -w apps/web',
      cwd: '../..',
      port: 4200,
      timeout: 180_000,
      reuseExistingServer: !process.env['CI'],
    },
  ],
});
