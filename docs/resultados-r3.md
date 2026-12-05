# Resultados de la fase R3 (2026-12-05)

Ejecutado en local (Windows 11, Node 24, PostgreSQL 16, versitygw, Mailpit y ClamAV en Docker).
**La CI de R3 no se ha ejecutado**: el código no se ha subido.

No hay casos de QA escritos para R3. Las pruebas salen de los criterios de aceptación y las escribió
quien escribió el código: no son una revisión de QA independiente.

## Resumen

| Comprobación | Resultado |
|---|---|
| Pruebas de la API (unitarias e integración) | 532 de 532 |
| Pruebas web unitarias | 13 de 13 |
| Extremo a extremo (escritorio y 360 px) | 40 de 40 en Chromium |
| Formato, lint, tipos, límites entre módulos, contrato y compilación | Sin errores |
| Dependencias de producción (`npm audit`) | 0 vulnerabilidades |
| Chrome, Edge, CI, imágenes de contenedor y análisis de secretos | No ejecutados en R3 |

En la primera corrida completa, dos pruebas de `plataforma-datos` superaron los 30 segundos por la
acumulación de empresas de prueba. Se limitó a una vez al día la purga del registro de
integraciones, que recorría todas las empresas en cada vuelta, y se dio más plazo a esas dos
pruebas.

## Condición de salida: límites de plan y seguridad de integraciones

| Qué | Prueba |
|---|---|
| Los límites impiden altas, también simultáneas, sin borrar lo existente | `planes` |
| Una credencial opera solo en su empresa y alcance; expira, rota y se revoca | `integraciones` |
| Límite por credencial con 429 y `Retry-After`, y registro sin secretos | `integraciones` |
| Webhooks firmados; destinos internos rechazados al guardar y al enviar | `integraciones`, `transporte.https`, dominio de `integraciones` |
| OAuth con PKCE y permisos mínimos; desconectar borra los tokens | `oficina` (contra un simulador) |

No hubo prueba de penetración ni revisión de seguridad independiente.

## Pruebas por historia

Archivos de `apps/api/test/` que citan cada historia y archivos de `apps/web/e2e/` que recorren su
pantalla. Un recorrido de extremo a extremo no comprueba todos los criterios de la historia.

| Historia | API | Extremo a extremo |
|---|---|---|
| HU-070 Consumo por empresa | `planes` | `plataforma-datos` |
| HU-050 Planes y suscripciones | `planes` | `plataforma-datos` |
| HU-051 Mi plan | `planes` | `plataforma-datos` |
| HU-026 Cotizaciones | `compras` | `compras` |
| HU-027 Recepciones | `compras` | `compras` (sin entrada al almacén) |
| HU-028 Almacenes y productos | `inventario` | `inventario` |
| HU-029 Movimientos y existencias | `inventario` | `inventario` |
| HU-030 Activos y mantenimientos | `inventario` | `inventario` (alta y detalle) |
| HU-032 Rendiciones | `finanzas` | `finanzas` |
| HU-033 Presupuestos | `finanzas` | `finanzas` |
| HU-035 Vencimiento de documentos | `finanzas` | Sin recorrido propio |
| HU-037 Avisos de tareas | `automatizaciones` | Sin pantalla propia |
| HU-065 Recordatorios y envíos | `automatizaciones` | `integraciones` (guardar) |
| HU-038 Reglas de automatización | `automatizaciones` | `integraciones` |
| HU-039 Ejecuciones y reintentos | `automatizaciones` | Sin recorrido propio |
| HU-048 Credenciales | `integraciones` | `integraciones` |
| HU-068 API pública | `integraciones` | Sin pantalla |
| HU-069 Límites y registro | `integraciones` | `integraciones` (solo la pantalla) |
| HU-049 Microsoft 365 y Google Workspace | `oficina` | `integraciones` (solo la pantalla) |
| HU-081 Webhooks | `integraciones` | `integraciones` (alta) |
| HU-085 Reporte de inventario | `inventario` | `inventario` |
| HU-066 Tendencias y PDF | `tendencias` | `finanzas` |

## Lo que R3 no cierra

- **HU-068 CA1:** no hay entorno de pruebas de la API; requiere un despliegue.
- **HU-049:** los conectores no se han probado contra Microsoft ni Google; falta registrar una
  aplicación OAuth en cada uno.
- **HU-048 CA1:** no hay gestor de secretos de nube.

El resto de límites, y las interpretaciones por confirmar (de la 48 en adelante), están en
`verificaciones-diferidas.md`.
