# Guía de demostración

Deja el sistema completo, de R0 a R4, para recorrerlo en una presentación. **Es un entorno de
demostración, no de producción:** todo lo externo (correo, mensajes de texto, IA, pagos, Microsoft
365 y Google Workspace, antimalware) funciona contra un simulador. Los supuestos que lo permiten
están en la última sección; ninguno cierra una verificación diferida real
(`verificaciones-diferidas.md`).

## Preparación

```sh
npm install
npm run setup:env
npm run services:up           # PostgreSQL, almacén de archivos y simulador de correo
npm run db:migrate
npm run demo:reiniciar -w apps/api   # opcional: base vacía (borra los datos de desarrollo)
npm run db:seed               # empresas, usuarios y segundo factor de demostración
npm run demo:datos -w apps/api       # datos de negocio de «Comercial Andina SAC»
```

En terminales separadas:

```sh
npm run dev:api
npm run dev:web                      # http://localhost:4200
npm run demo:oficina -w apps/api     # simulador de Microsoft 365 y Google (puerto 3900)
npm run respaldo:programar           # respaldo cada 15 minutos con réplica (opcional)
```

Correos y mensajes de texto: http://localhost:58025.

> Las corridas de extremo a extremo escriben en la base que indique `DB_NAME` (por defecto, la de
> desarrollo, y cancelan la suscripción de «Comercial Andina SAC»). Para no estropear la
> demostración, ejecútelas con `DB_NAME=nexus_test` (base sembrada con `db:seed`). Si ya las corrió
> contra la de desarrollo, repita `demo:reiniciar`, `db:seed` y `demo:datos`.

## Accesos

La contraseña de todas las cuentas es `SEED_PASSWORD` de `.env`.

Las cuentas de administrador y superadministrador piden segundo factor. Todas comparten un secreto
de demostración; el código vigente se obtiene con:

```sh
npm run demo:codigo -w apps/api
```

| Persona | Correo | Para mostrar |
|---|---|---|
| Superadministradora | `super1@nexus.test` | Empresas, planes, suscripciones, módulos, auditoría de plataforma |
| Administrador | `admin.a@andina.test` | Configuración, roles, usuarios, asistente, integraciones, auditoría |
| Colaboradora | `ana.perez@andina.test` | Solicitudes, tareas, asistente |
| Jefe de Operaciones | `luis.rojas@andina.test` | Aprobaciones, tareas, panel |
| Gerente | `maria.gomez@andina.test` | Aprobación de presupuestos, reportes gerenciales |
| Compras | `carla.vega@andina.test` | Proveedores, cotizaciones, órdenes, recepciones |
| Financiero | `felix.ramos@andina.test` | Presupuestos, rendiciones |
| Almacén | `hugo.torres@andina.test` | Inventario, activos y mantenimientos |
| Auditor | `carlos.diaz@andina.test` | Consulta de auditoría, solo lectura |

Las otras empresas: «Servicios del Sur SAC» (`admin@sur.test`) para el aislamiento, y «Empresa C»
suspendida (`user@empresac.test`).

## Qué contienen los datos

- **Solicitudes** de Ana: una aprobada, una rechazada, una observada, una pendiente, un borrador y
  dos de capacitación.
- **Compras:** tres proveedores, dos cotizaciones comparadas (una elegida con justificación), una
  orden emitida con recepción parcial de 25 de 40 unidades.
- **Gastos:** ocho de movilidad aprobados; uno de 980.00 frente a una mediana de unos 52, que el
  análisis de anomalías señala con su criterio.
- **Presupuestos** aprobados del mes, **tareas** (una vence en 2 días), **documentos** (la póliza
  vence en 12 días), una **regla de automatización** y una **credencial** de API.
- **Inventario:** dos almacenes, cuatro productos, movimientos, tóner bajo su mínimo (aviso de
  reposición), un activo asignado con mantenimiento.
- **Plan** «Plan Profesional» con precio, con la suscripción por vencer en 20 días.
- **Asistente** habilitado, con consultas ya registradas.

## Recorrido sugerido

| Fase | Qué mostrar | Dónde |
|---|---|---|
| R0 | Ingreso con segundo factor; aislamiento (ver «Sur»); auditoría | Ingreso; Auditoría |
| R1 | Empresas y módulos; roles; usuarios e invitación | Plataforma; Configuración |
| R1 | Solicitud con flujo de dos niveles, observación y subsanación | Solicitudes (Ana, Luis, María) |
| R2 | Orden de compra, cotizaciones, recepción; gasto con comprobante | Compras; Gastos |
| R3 | Presupuestos y desviación; tendencias en PDF; inventario y avisos | Reportes; Inventario |
| R3 | Credencial y API pública; regla de automatización; conectores de oficina | Configuración → Integraciones |
| R4 | Asistente con fuentes; «no tengo información»; resumen; anomalías | Asistente; Reportes → Anomalías |
| R4 | Registro de interacciones | Auditoría → Interacciones de IA |
| R4 | Pagar la renovación, guardar el método, rechazo con la tarjeta que termina en 0002 | Mi plan |
| Continuidad | Respaldo cifrado con réplica y restauración de prueba | `npm run respaldo`, `respaldo:simulacro` |

## Supuestos que desbloquean la demostración

Cada fila es un punto «bloqueante» de `verificaciones-diferidas.md` y cómo se muestra aquí. Ninguno
se da por cerrado para producción.

| Punto | Supuesto de la demostración | Qué falta para producción |
|---|---|---|
| HU-077 CA2/CA3/CA5, HU-048 CA1, HU-068 CA1 | Este entorno local hace de entorno de pruebas; los secretos viven en `.env` | Proveedor de nube, entornos desplegados, gestor de secretos, rama protegida |
| HU-074 CA1 | `npm run respaldo:programar` repite el respaldo cada 15 minutos | Programarlo en el servidor |
| HU-074 CA2 | `RESPALDO_REPLICA_DIR` copia a otra carpeta | Otro disco, servidor o región |
| HU-079 CA1, HU-080 CA4 | Correo y mensajes de texto llegan al simulador (Mailpit) | Proveedores reales |
| HU-086 CA5 | La semilla crea dos superadministradores activos con segundo factor | Dos personas reales |
| HU-049 CA1/CA2 | `demo:oficina` acepta la autorización y responde calendario y correo | Aplicaciones OAuth registradas en cada proveedor |
| HU-044 CA5 | Respuestas de un modelo simulado que solo ve lo que el usuario puede ver | Proveedor de IA y garantía de no entrenamiento |
| HU-071 CA1/CA2 | Página de pago y webhooks firmados del simulador (tarjeta que termina en 0002 se rechaza) | Pasarela real |
| TC-034, TC-031 | Medidas y restauración en este equipo | Entorno equivalente a producción |
| HU-073 CA3, TC-174 | No se simulan: dependen de decisiones de la empresa operadora y de otros navegadores | — |
| Antimalware | `ANTIVIRUS_MODO=simulado` | ClamAV en producción |
| Segundo factor | Secreto compartido por todas las cuentas sembradas | Cada persona enrola su teléfono |
