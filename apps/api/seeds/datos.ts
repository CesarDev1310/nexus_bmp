// Datos ficticios de la fase 2 de QA (HU-001 CA8).
export const EMPRESAS = [
  {
    id: '0a000000-0000-4000-8000-000000000001',
    razonSocial: 'Comercial Andina SAC',
    ruc: '20123456789',
    estado: 'Activa',
    usuarios: [
      ['admin.a@andina.test', 'Administrador', 'Andina', 'Activo'],
      ['admin.a2@andina.test', 'Segundo Administrador', 'Andina', 'Activo'],
      ['ana.perez@andina.test', 'Ana', 'Pérez', 'Activo'],
      ['luis.rojas@andina.test', 'Luis', 'Rojas', 'Activo'],
      ['maria.gomez@andina.test', 'María', 'Gómez', 'Activo'],
      ['pedro.salas@andina.test', 'Pedro', 'Salas', 'Activo'],
      ['rosa.quispe@andina.test', 'Rosa', 'Quispe', 'Activo'],
      ['carlos.diaz@andina.test', 'Carlos', 'Díaz', 'Activo'],
      ['ex.usuario@andina.test', 'Ex', 'Usuario', 'Inactivo'],
    ],
  },
  {
    id: '0b000000-0000-4000-8000-000000000002',
    razonSocial: 'Servicios del Sur SAC',
    ruc: '20987654321',
    estado: 'Activa',
    usuarios: [['admin@sur.test', 'Administrador', 'Sur', 'Activo']],
  },
  {
    id: '0c000000-0000-4000-8000-000000000003',
    razonSocial: 'Empresa C Auxiliar SAC',
    ruc: '20555555555',
    estado: 'Suspendida',
    usuarios: [['user@empresac.test', 'Usuario', 'Empresa C', 'Activo']],
  },
] as const;
