# Resultados de la fase R2 (2026-12-05)

Ejecutado en local (Windows 11, Node 24, PostgreSQL 16, versitygw, Mailpit y ClamAV en Docker).
**La CI de R2 no se ha ejecutado**: el código no se ha subido.

No hay casos de QA escritos para R2. Las pruebas salen de los criterios de aceptación y las escribió
quien escribió el código: no son una revisión de QA independiente.

## Resumen

| Comprobación | Resultado |
|---|---|
| Pruebas de la API (unitarias e integración) | 399 de 399 |
| Pruebas web unitarias | 13 de 13 |
| Extremo a extremo (escritorio y 360 px) | 32 de 32 en Chromium |
| Formato, lint, tipos, límites entre módulos, contrato y compilación | Sin errores |
| Dependencias de producción (`npm audit`) | 0 vulnerabilidades |
| Chrome, Edge, CI, imágenes de contenedor y análisis de secretos | No ejecutados en R2 |

## Pruebas por historia

Archivos de `apps/api/test/` que citan cada historia y archivos de `apps/web/e2e/` que recorren su
pantalla. Un recorrido de extremo a extremo no comprueba todos los criterios de la historia.

| Historia | API | Extremo a extremo |
|---|---|---|
| HU-007 Plan y vigencia | `plataforma-datos` | `plataforma-datos` |
| HU-011 Historial de actividad | `auditoria-datos` | `plataforma-datos` |
| HU-067 Valores anteriores y nuevos | `auditoria-datos` | `plataforma-datos` |
| HU-047 Consulta de auditoría | `auditoria-datos` | `plataforma-datos` |
| HU-073 Datos personales | `auditoria-datos` | `plataforma-datos` |
| HU-080 Exportación y retención | `plataforma-datos` | `plataforma-datos` (retención y rechazo del paquete) |
| HU-057 Cierre y cambios posteriores | `auditoria-datos` | `plataforma-datos` |
| HU-059 Delegación | `aprobacion-avanzada` | `aprobacion-avanzada` |
| HU-060 Rutas condicionales | `aprobacion-avanzada`, `solicitudes` | `aprobacion-avanzada` |
| HU-078 Calendario laboral | `aprobacion-avanzada` | `aprobacion-avanzada` |
| HU-064 Preferencias de notificación | `aprobacion-avanzada` | `aprobacion-avanzada` (guardar) |
| HU-016 Filtros del panel | `avisos-reportes`, `indicadores` | `indicadores` |
| HU-043 Indicadores de aprobación | `indicadores` | `indicadores` |
| HU-063 Repositorio documental | `documentos` | `compras` |
| HU-061 Centros de costo | `compras` | `compras` |
| HU-023 Proveedores | `compras` | `compras` |
| HU-024 Solicitudes de compra | `compras` | `compras` |
| HU-025 Órdenes de compra | `compras` | `compras` |
| HU-031 Gastos | `gastos` | `gastos-tareas` |
| HU-062 Aprobación de gastos | `gastos` | `gastos-tareas` |
| HU-015 Indicadores de gastos y compras | `gastos`, `compras` | `gastos-tareas` |
| HU-036 Tareas | `tareas` | `gastos-tareas` |
| HU-082 Reporte de compras | `compras` | `gastos-tareas` (solo la pantalla) |
| HU-083 Reporte de gastos | `gastos` | `gastos-tareas` (filtro y exportación) |
| HU-084 Reporte de tareas | `tareas` | `gastos-tareas` (solo la pantalla) |

La condición de salida de R2 (compra y gasto de extremo a extremo) la cubren `compras` y
`gastos-tareas`.

Lo que queda sin comprobar está en `verificaciones-diferidas.md`.
