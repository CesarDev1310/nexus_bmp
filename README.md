# NEXUS Business Management Platform

Plataforma SaaS multiempresa. Los requerimientos y las historias de usuario están en `proyecto/`.
Estado: **fases R0 a R4** construidas. Lo que falta comprobar está en
`docs/verificaciones-diferidas.md`; los resultados, en `docs/resultados-r2.md`,
`docs/resultados-r3.md` y `docs/resultados-r4.md`. La API pública se describe en `docs/api-publica.md`. Para presentar el sistema completo,
vea `docs/demostracion.md`.

## Qué incluye

- Plataforma: empresas, módulos, administradores y superadministradores.
- Acceso: sesión, segundo factor (TOTP), recuperación de contraseña y bloqueo por intentos.
- Empresa: parámetros, áreas, cargos, usuarios, roles y permisos.
- Solicitudes: tipos y formularios, flujos de aprobación, adjuntos con antimalware, plazos,
  reasignación, delegaciones, rutas condicionales, calendario hábil, historial, notificaciones,
  correo, panel, indicadores y exportación.
- Compras: centros de costo, proveedores, solicitud de compra y órdenes.
- Gastos: categorías, registro y aprobación sobre el motor de solicitudes.
- Inventario: almacenes, productos, movimientos, activos y mantenimientos.
- Compras y gastos ampliados: cotizaciones, recepciones, rendiciones y presupuestos.
- Documentos (con vencimientos) y tareas.
- Planes, límites y consumo por empresa.
- Avisos, recordatorios y reglas de automatización.
- Integraciones: credenciales, API pública, webhooks y conectores de Microsoft 365 y Google
  Workspace (probados solo contra un simulador).
- Reportes de compras, gastos, tareas e inventario, y tendencias en PDF.
- Asistente de IA con permisos y fuentes, registro de interacciones, resúmenes y anomalías
  (solo contra un simulador; sin proveedor elegido).
- Pagos del plan: pasarela con página de pago del proveedor, webhooks firmados e idempotentes,
  renovación automática, reintentos y gracia de 15 días (solo contra un simulador).
- Operación: salud, métricas, alertas y respaldos cifrados.

## Requisitos

Node 24, npm 11 y Docker.

## Arranque local

```sh
npm install
npm run setup:env     # crea o completa .env con secretos aleatorios
npm run services:up   # PostgreSQL, almacén de archivos y simulador de correo
npm run antivirus:up  # ClamAV; la primera vez descarga firmas y tarda varios minutos
npm run db:migrate
npm run db:seed       # empresas, usuarios y tipos de solicitud ficticios
npm run dev:api       # http://localhost:3000/api/v1
npm run dev:web       # http://localhost:4200  (en otra terminal)
```

Si ya tenía una copia anterior: repita `setup:env`, `db:migrate` y `db:seed`, y reinicie la API.

Los conectores de oficina quedan apagados hasta definir las variables `OFICINA_*` (ver
`.env.example`).

Sin ClamAV, ponga `ANTIVIRUS_MODO=simulado` en `.env`: solo detecta el archivo de prueba EICAR.

Los correos no salen al exterior; se leen en http://localhost:58025.

Usuarios de prueba: ver `apps/api/seeds/datos.ts`. Su contraseña es `SEED_PASSWORD` de `.env`.
Las cuentas de administrador y superadministrador piden configurar el segundo factor.

Pila completa con TLS (https://localhost:8443):

```sh
docker compose --profile app up -d --build
```

## Verificación

```sh
npm run services:up
npm run verify               # formato, lint, límites, compilación, contrato y pruebas
npm run e2e -w apps/web      # requiere base migrada y sembrada
```

- `PW_CHANNEL=msedge` o `PW_CHANNEL=chrome` usan el navegador instalado.
- `E2E_API_PORT=3001 E2E_WEB_PORT=4201` evitan chocar con servidores ya abiertos.
- Las pruebas de extremo a extremo crean datos en la base de desarrollo y restablecen el segundo
  factor de `admin.a2@andina.test` y `super2@nexus.test`.
- Las pruebas de la API recrean la base `nexus_test` en cada ejecución.

## Operación

```sh
npm run superadmin -- --verificar   # exige dos superadministradores activos
npm run respaldo                    # respaldo cifrado
npm run respaldo:simulacro          # prueba de restauración
```

Procedimientos completos, incluida la prueba de carga: `docs/procedimientos.md`.

## Estructura

```
apps/api/src/shared/    configuración, base de datos, archivos, correo, tareas y errores
apps/api/src/modules/   accesos, administracion, auditoria, correo, empresas, identidad,
                        notificaciones, operacion, organizacion, solicitudes, compras,
                        gastos, documentos, tareas, exportaciones, inventario,
                        automatizaciones, integraciones, analitica
apps/api/migrations/    SQL: roles, RLS y esquema
apps/web/               Angular + Tailwind
infra/                  roles de base de datos, imágenes y Caddy
scripts/                entorno, respaldos y prueba de carga
```

## Reglas al agregar código

- Todo acceso a datos pasa por `TenantDb.enEmpresa(sesion.empresaId, ...)`. El id nunca viene del
  cliente.
- Toda tabla operativa lleva `empresa_id NOT NULL`, RLS `ENABLE` + `FORCE` y su política (lo
  comprueba TC-007).
- Un módulo usa a otro solo por su `index.ts`.
- Un recurso inexistente o ajeno lanza `RecursoNoEncontrado`; la falta de permiso,
  `AccesoDenegado`. Ambos se auditan.
- La auditoría de una operación va en su misma transacción (`AuditoriaService.registrar`).
- Toda ruta exige sesión salvo `@Publico()`. Los sondeos se marcan `@SinActividad()`.
- Las tareas en segundo plano se registran en `Planificador` y deben soportar varias instancias.
- Tras cambiar la API: `npm run openapi -w apps/api`.
