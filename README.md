# NEXUS Business Management Platform

Plataforma SaaS multiempresa. Los requerimientos y las historias de usuario están en `proyecto/`.
Estado: **fase R0 (fundamentos)** — HU-077, HU-005, HU-046 y HU-001.

## Requisitos

Node 24, npm 11 y Docker.

## Arranque local

```sh
npm install
npm run setup:env     # crea .env con contraseñas aleatorias
npm run db:up         # PostgreSQL en el puerto 55432
npm run db:migrate
npm run db:seed       # empresas y usuarios ficticios
npm run dev:api       # http://localhost:3000/api/v1
npm run dev:web       # http://localhost:4200  (en otra terminal)
```

Usuarios de prueba: ver `apps/api/seeds/datos.ts`. Su contraseña es `SEED_PASSWORD` de `.env`.

Pila completa con TLS (https://localhost:8443):

```sh
docker compose --profile app up -d --build
```

## Verificación

```sh
npm run verify               # formato, lint, límites, compilación, contrato y pruebas
npm run e2e -w apps/web      # requiere base migrada y sembrada
```

`PW_CHANNEL=msedge` usa el navegador instalado en lugar de descargar Chromium.
Las pruebas de la API recrean la base `nexus_test` en cada ejecución.

## Estructura

```
apps/api/src/shared/    configuración, secretos, reloj, errores y TenantDb
apps/api/src/modules/   identidad, empresas, auditoria, notificaciones
apps/api/migrations/    SQL: roles, RLS, auditoría e identidad
apps/web/               Angular + Tailwind
infra/                  roles de base de datos, imágenes y Caddy
```

## Reglas al agregar código

- Todo acceso a datos pasa por `TenantDb.enEmpresa(sesion.empresaId, ...)`. El id nunca viene del cliente.
- Toda tabla operativa lleva `empresa_id NOT NULL`, RLS `ENABLE` + `FORCE` y su política (lo comprueba TC-007).
- Un módulo usa a otro solo por su `index.ts`.
- Un recurso inexistente o ajeno lanza `RecursoNoEncontrado`; la falta de permiso, `AccesoDenegado`. Ambos se auditan.
- La auditoría de una operación va en su misma transacción (`AuditoriaService.registrar`).
- Toda ruta exige sesión salvo `@Publico()`. Los sondeos se marcan `@SinActividad()`.
- Tras cambiar la API: `npm run openapi -w apps/api`.

Ver `docs/verificaciones-diferidas.md` para lo que R0 deja pendiente.
