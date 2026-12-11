# Resultados de la fase R4 (2026-12-06)

Ejecutado en local (Windows 11, Node 24, PostgreSQL 16, versitygw, Mailpit y ClamAV en Docker).
**La CI de R4 no se ha ejecutado**: el código no se ha subido.

No hay casos de QA escritos para R4. Las pruebas salen de los criterios de aceptación y las escribió
quien escribió el código: no son una revisión de QA independiente.

## Resumen

| Comprobación | Resultado |
|---|---|
| Pruebas de la API (unitarias e integración) | 638 de 638. En la última corrida completa dos pruebas (`oficina` y `planes`) superaron los 30 s por la acumulación de empresas; pasan solas y con 90 s de plazo (mismo caso que en R3) |
| Pruebas web unitarias | 13 de 13 |
| Extremo a extremo de R4 (escritorio y 360 px) | 8 de 8 en Chromium (asistente 2 y pagos 2, en cada tamaño) |
| Formato, lint, tipos, límites entre módulos, contrato y compilación | Sin errores |
| Proveedor de IA y pasarela de pagos reales | No ejecutados: solo simuladores |
| Chrome, Edge, CI, imágenes de contenedor y análisis de secretos | No ejecutados en R4 |

El extremo a extremo de 360 px encontró una región con desplazamiento sin acceso por teclado en la
tabla de pagos de «Mi plan» (regla `scrollable-region-focusable` de axe); se corrigió.

## Demostración

Se agregó una carga de datos de negocio (`npm run demo:datos -w apps/api`) que opera la API real
como cada persona, un segundo factor de demostración, un simulador de oficina ejecutable, un
respaldo programado con réplica y `docs/demostracion.md`. La carga se verificó completa en la base
de pruebas; **no se ha ejecutado sobre la base de desarrollo**, que conserva datos de corridas
anteriores y debe reiniciarse antes (`demo:reiniciar`).

## Condición de salida: permisos e inyección de instrucciones

| Qué | Prueba |
|---|---|
| La recuperación filtra por empresa y por permisos: no se cita lo que la persona no puede ver | `asistente` |
| Si no hay datos, la respuesta lo declara y no inventa; las citas inexistentes se descartan | `asistente` |
| El asistente es de solo lectura: no tiene dependencias hacia acciones de negocio | regla `asistente-solo-lectura` de dependency-cruiser, `asistente` |
| Instrucciones dentro de los datos de la empresa o de la pregunta no se obedecen | `asistente`, `prompt` (unitaria) |
| La respuesta se limpia de enlaces, imágenes, marcado y caracteres de control | `prompt` (unitaria) |
| Cada interacción queda registrada con fuentes, modelo y consumo, y solo la ve quien audita | `asistente` |
| Límite de consultas por hora y por persona | `asistente` |
| Las anomalías explican su criterio y solo la revisa quien tiene permiso | `asistente`, `anomalias-gastos` |
| Webhooks de pago con firma, tolerancia de tiempo e idempotencia ante repetición y concurrencia | `pagos` |
| Un cobro fallido avisa y reintenta; la suspensión llega solo tras 15 días de gracia | `pagos`, `pagos` (unitaria) |

No hubo prueba de penetración ni revisión de seguridad independiente.

## Pruebas por historia

| Historia | API | Extremo a extremo |
|---|---|---|
| HU-044 Asistente con permisos y fuentes | `asistente`, `proveedor-anthropic` | `asistente` |
| HU-072 Registro de interacciones | `asistente` | `asistente` |
| HU-045 Resúmenes y anomalías | `asistente`, `anomalias-gastos` | `asistente` |
| HU-071 Pasarela de pagos | `pagos` | `pagos` |

## Lo que R4 no cierra

- **HU-044 CA5:** no hay proveedor de IA elegido; el adaptador de Anthropic solo se probó contra un
  servidor local. La garantía de no entrenar con datos de la empresa es contractual y se verifica al
  elegir proveedor.
- **HU-071 CA1 y CA2:** no hay pasarela real; la captura de la tarjeta y la firma de los webhooks
  se probaron con el simulador.
- Los detectores de anomalías de compras e inventario se ejercen en las pruebas solo en cuanto a que
  corren sin fallar; la regla con datos reales se probó con gastos.

Las interpretaciones por confirmar (de la 69 en adelante) están en `verificaciones-diferidas.md`.
