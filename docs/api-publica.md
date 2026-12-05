# API pública de NEXUS (versión 1)

Para integrar otros sistemas con los datos de **una** empresa. El contrato exacto está en
[`apps/api/contratos/publico-v1.json`](../apps/api/contratos/publico-v1.json) y en
`apps/api/openapi.json` (rutas `/api/v1/publico/…`).

## Autenticación

El Administrador crea una credencial en **Configuración → Integraciones**. La clave se muestra una
sola vez; NEXUS solo guarda su huella.

```http
GET /api/v1/publico/tareas HTTP/1.1
Authorization: Bearer nxk_…
```

- La credencial actúa en nombre de quien la creó, **solo con los alcances concedidos** y mientras
  esa persona conserve el permiso en toda la empresa.
- Vence en la fecha indicada (como máximo un año). Rotarla invalida la clave anterior al instante.
- Guarde la clave en un gestor de secretos. No la ponga en el código ni en la dirección.

## Operaciones

| Operación | Alcance |
|---|---|
| `GET /publico/solicitudes` | `solicitudes.consultar` |
| `GET /publico/tareas` | `tareas.consultar` |
| `POST /publico/tareas` | `tareas.crear` |
| `GET /publico/inventario/existencias` | `inventario.consultar` |

Los listados admiten `pagina` y `tamano` (20 por defecto, 100 como máximo) y responden
`{ elementos, total, pagina, tamano }`.

Para crear una tarea:

```json
{
  "titulo": "Revisar contrato",
  "prioridad": "Media",
  "fechaLimite": "2027-01-15",
  "responsableId": "…"
}
```

Envíe `responsableId` o `areaId`. Con la cabecera `Idempotency-Key`, repetir la petición devuelve
la misma tarea en lugar de crear otra.

## Errores y límites

Todo error tiene la forma `{ codigo, mensaje, campo, correlacionId }`.

| Estado | Significa |
|---|---|
| 401 | Falta la credencial, no es válida, venció o fue revocada. |
| 403 | La credencial no tiene el alcance, o la empresa no está activa. |
| 422 | Algún dato no es válido; `campo` dice cuál. No se admiten campos desconocidos. |
| 429 | Superó el límite por minuto de la credencial. Respete `Retry-After`. |

Cada llamada queda en el registro de integraciones de la empresa durante 90 días.

## Webhooks

NEXUS avisa por `POST` a una dirección `https` pública cuando ocurre un evento suscrito:
`solicitud.creacion`, `solicitud.actualizacion`, `solicitud.cambio_estado`, `tarea.creacion`,
`tarea.actualizacion` y `tarea.cambio_estado`.

```json
{
  "id": "solicitud:…:cambio_estado:3",
  "tipo": "solicitud.cambio_estado",
  "ocurrido": "2026-12-03T15:00:00.000Z",
  "datos": { "id": "…", "estado": "Aprobada", "codigo": "SOL-2026-00001" }
}
```

Cabeceras: `X-Nexus-Evento`, `X-Nexus-Evento-Id` y `X-Nexus-Firma`.

**Verifique la firma** antes de usar el contenido. `X-Nexus-Firma` es `t=<segundos>,v1=<hex>`,
donde `v1` es HMAC-SHA256, con el secreto del webhook, de `<t>.<cuerpo tal como llegó>`. Compare en
tiempo constante y rechace marcas de más de cinco minutos.

```js
const { createHmac, timingSafeEqual } = require('node:crypto');

function firmaValida(secreto, cabecera, cuerpo) {
  const { t, v1 } = Object.fromEntries(cabecera.split(',').map((parte) => parte.split('=')));
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const esperada = createHmac('sha256', secreto).update(`${t}.${cuerpo}`).digest();
  const recibida = Buffer.from(v1 ?? '', 'hex');
  return recibida.length === esperada.length && timingSafeEqual(recibida, esperada);
}
```

- Responda 2xx en menos de 10 segundos. Las redirecciones no se siguen.
- Si falla, NEXUS reintenta a 1 minuto, 5 minutos, 30 minutos y 2 horas; después la entrega queda
  como fallida.
- Un mismo evento puede llegar más de una vez: use `X-Nexus-Evento-Id` para no repetir el trabajo.

## Versiones y cambios

- La versión va en la ruta (`/api/v1`).
- Dentro de una versión **solo se agregan** operaciones, campos opcionales y campos de respuesta.
  Quien consume debe ignorar lo que no conozca.
- Quitar o renombrar un campo, cambiar su tipo, exigir uno nuevo o cambiar un código de error pide
  una versión nueva.
- Una versión se retira avisando **con al menos 90 días** de anticipación, durante los cuales
  conviven la anterior y la nueva.
- La prueba de contrato (`apps/api/test/integraciones.spec.ts`) falla si la versión 1 deja de
  cumplir lo publicado.

Todavía no hay un entorno de pruebas separado para integradores: llegará con el despliegue.
