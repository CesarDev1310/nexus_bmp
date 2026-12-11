// Límites del monolito modular (HU-077 CA1, TC-002).
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'modulo-solo-por-su-api-publica',
      severity: 'error',
      comment: 'Un módulo usa a otro únicamente a través de su index.ts.',
      from: { path: '^src/modules/([^/]+)/' },
      to: { path: '^src/modules/([^/]+)/', pathNot: ['^src/modules/$1/', '^src/modules/[^/]+/index\\.ts$'] },
    },
    {
      name: 'asistente-solo-lectura',
      severity: 'error',
      comment:
        'HU-044 CA3: el asistente no depende de ningún módulo que apruebe, rechace o ejecute ' +
        'operaciones. Lee los datos solo por las fuentes que cada módulo registra en shared/ia.',
      from: { path: '^src/modules/asistente/' },
      to: {
        path: '^src/modules/',
        pathNot: [
          '^src/modules/asistente/',
          '^src/modules/(accesos|auditoria|empresas|organizacion|notificaciones)/index\\.ts$',
        ],
      },
    },
    {
      name: 'dominio-independiente',
      severity: 'error',
      comment: 'El dominio no depende de otras capas ni del framework.',
      from: { path: '^src/modules/[^/]+/domain/' },
      to: { path: ['/application/', '/infrastructure/', 'node_modules/(@nestjs|kysely|pg|express)'] },
    },
    {
      name: 'aplicacion-sin-infraestructura',
      severity: 'error',
      comment: 'La capa de aplicación depende de puertos, no de implementaciones.',
      from: { path: '^src/modules/[^/]+/application/' },
      to: { path: ['^src/modules/[^/]+/infrastructure/', 'node_modules/express'] },
    },
    {
      name: 'compartido-sin-modulos',
      severity: 'error',
      from: { path: '^src/shared/' },
      to: { path: '^src/modules/' },
    },
    {
      name: 'sin-ciclos',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    tsConfig: { fileName: 'tsconfig.json' },
    tsPreCompilationDeps: true,
  },
};
