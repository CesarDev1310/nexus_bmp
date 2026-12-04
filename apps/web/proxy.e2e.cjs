// Proxy para correr las pruebas E2E en puertos propios (ver playwright.config.ts).
module.exports = {
  '/api': {
    target: `http://127.0.0.1:${process.env.E2E_API_PORT || 3000}`,
    secure: false,
    xfwd: true,
  },
};
