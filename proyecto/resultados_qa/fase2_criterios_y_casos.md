# Fase 2 — Criterios de Aceptación y Casos de Prueba Funcionales (MVP)

**Proyecto:** NEXUS Business Management Platform
**Base:** `historias_de_usuario_nexus_business_management_platform_v2.4.md`
**Alcance:** 36 historias de R0 y R1
**Totales:** 80 criterios Gherkin y 174 casos de prueba (63 positivos, 77 negativos, 34 de límite)
**Estado:** diseñados, **sin ejecutar**

## 1. Resumen y Supuestos

Los siguientes valores no están definidos en las historias. Se asumen para tener un resultado esperado verificable:

| ID | `[SUPUESTO]` |
|---|---|
| S-01 | Error de validación: HTTP 422. Credenciales o sesión no válidas: 401. Conflicto de estado o duplicado: 409. Alta correcta: 201. |
| S-02 | Los textos exactos de los mensajes no están definidos; se verifica código y campo señalado. |
| S-03 | 10 MB equivale a 10 485 760 bytes. |
| S-04 | Una exportación de más de 50 000 filas se rechaza con aviso (no se trunca). |
| S-05 | Los límites de tiempo se prueban con reloj controlable en el entorno de pruebas. |

### Datos de prueba comunes (ficticios)

| Dato | Valor |
|---|---|
| Empresas | A: Comercial Andina SAC (RUC 20123456789). B: Servicios del Sur SAC (RUC 20987654321). C: empresa auxiliar para estados. |
| Plataforma | super1@nexus.test, super2@nexus.test |
| Administración A | admin.a@andina.test, admin.a2@andina.test |
| Organización A | Gerencia > Operaciones > Logística; Finanzas |
| Usuarios A | ana.perez (Colaborador, Operaciones), luis.rojas (jefatura de Operaciones), maria.gomez (jefatura de Gerencia), pedro.salas (respaldo), rosa.quispe, carlos.diaz (solo Auditor), ex.usuario (Inactivo) |
| Contraseña semilla | Clave-Prueba-2026! (solo entornos de prueba) |

### Trazabilidad de riesgos de la Fase 1

| Riesgo detectado | Cubierto en |
|---|---|
| Acceso a datos de otra empresa | TC-008, TC-009, TC-010 |
| Desvío de aprobaciones por bloqueo | TC-110 |
| Autoaprobación | TC-108, TC-109 |
| Decisiones y anulaciones simultáneas | TC-112, TC-136, TC-144 |
| Doble envío y correlativos | TC-127, TC-128, TC-129 |
| Sesión mantenida por consultas automáticas | TC-025, TC-157 |
| Adjuntos maliciosos o sensibles | TC-113, TC-116, TC-120 |
| Inyección de fórmulas en exportación | TC-168 |
| Pérdida del último administrador | TC-055, TC-089, TC-093 |

### Puntos a confirmar detectados al diseñar

- HU-022 CA3 avisa "al superior" sin definirlo cuando la etapa se asignó por usuario o por rol.
- HU-042 CA2 fija 50 000 filas sin decir qué pasa al superarlas (S-04).
- HU-034 no precisa si 10 MB es decimal o binario (S-03).
- Los códigos y mensajes de error de validación no están especificados (S-01, S-02).

## 2. Criterios de Aceptación y 3. Matriz de Casos de Prueba

### HU-077: Base técnica, integración continua y pruebas

```gherkin
# language: es
Característica: Base técnica, integración continua y pruebas

  # Cubre CA1, CA2
  Esquema del escenario: AC-077-01 - Control de calidad en cada cambio
    Dado un cambio enviado al repositorio
    Cuando incluye <defecto>
    Entonces la integración queda <resultado>

    Ejemplos:
      | defecto | resultado |
      | una prueba unitaria que falla | bloqueada |
      | una clave API escrita en el código | bloqueada |
      | un import a tablas internas de otro módulo | bloqueada |
      | ningún defecto | permitida |

  # Cubre CA3, CA4, CA5
  Escenario: AC-077-02 - Entornos, contrato de API y transporte seguro
    Dado el entorno de pruebas desplegado
    Cuando se consulta la API
    Entonces responde solo por TLS, bajo /api/v1, con OpenAPI y errores de formato único

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-001 | HU-077 / AC-077-01 | Bloquear integración con prueba fallida o secreto | Negativo | Tabla de Decisión | Pipeline activo en rama protegida | 1. Crear rama. 2. Agregar el defecto. 3. Abrir solicitud de integración. | Prueba con expect(2+2).toBe(5); constante API_KEY="sk_test_123456" | Pipeline en rojo en cada caso; integración impedida |
| TC-002 | HU-077 / AC-077-01 | Impedir acceso entre módulos | Negativo | EP | Regla de arquitectura en CI | 1. Importar un repositorio de otro módulo. 2. Ejecutar el pipeline. | Módulo Solicitudes importa UsuarioRepository de Identidad | Pipeline falla indicando la dependencia prohibida |
| TC-003 | HU-077 / AC-077-02 | Rechazar HTTP y validar formato de error | Negativo | EP | API de pruebas desplegada | 1. Llamar por HTTP. 2. Llamar por HTTPS a un recurso inexistente. | GET http://api.nexus.test/api/v1/solicitudes; GET https://api.nexus.test/api/v1/noexiste | HTTP redirige o rechaza; 404 con codigo, mensaje, campo e id de correlación |
| TC-004 | HU-077 / AC-077-02 | Aplicar migraciones en base vacía | Positivo | Flujo E2E | Base de datos vacía y secretos en el gestor | 1. Ejecutar migraciones. 2. Arrancar la API. | Comando de migración del proyecto sobre nexus_test | Migraciones sin error; API operativa sin secretos en archivos |

### HU-005: Aislamiento de datos multiempresa

```gherkin
# language: es
Característica: Aislamiento de datos multiempresa

  # Cubre CA1, CA2, CA3, CA7
  Escenario: AC-005-01 - Aislamiento en la base de datos
    Dado las tablas operativas con datos de las empresas A y B
    Cuando el rol de la aplicación consulta sin contexto de empresa
    Entonces no obtiene filas y no puede desactivar las políticas

  # Cubre CA4, CA5, CA6, CA8
  Escenario: AC-005-02 - Aislamiento en la API y en recursos
    Dado un usuario autenticado de la empresa A
    Cuando intenta acceder a un recurso de la empresa B
    Entonces recibe 404, sin datos de B, y queda auditado

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-005 | HU-005 / AC-005-01 | Consultar sin contexto devuelve cero filas | Negativo | EP | A y B con 3 solicitudes cada una | 1. Conectar con el rol de la aplicación. 2. Consultar sin fijar empresa. | SELECT * FROM solicitud | 0 filas |
| TC-006 | HU-005 / AC-005-01 | Impedir que el rol de aplicación evada RLS | Negativo | EP | Rol de aplicación configurado | 1. Intentar desactivar RLS. 2. Revisar atributos del rol. | ALTER TABLE solicitud DISABLE ROW LEVEL SECURITY | Error de permisos; el rol no tiene BYPASSRLS ni es dueño de la tabla |
| TC-007 | HU-005 / AC-005-01 | Verificar empresa_id y RLS en todas las tablas operativas | Positivo | EP | Migraciones aplicadas | 1. Consultar el catálogo. 2. Comparar con la lista de tablas de plataforma. | pg_class.relrowsecurity y columnas empresa_id | Toda tabla operativa tiene empresa_id NOT NULL y RLS activa; identidad accesible solo por funciones restringidas |
| TC-008 | HU-005 / AC-005-02 | Acceder a solicitud de otra empresa por ID | Negativo | EP | ana.perez autenticada; SOL-2026-000001 pertenece a B | 1. Enviar la petición con el id de B. 2. Revisar auditoría. | GET /api/v1/solicitudes/{id de B} | HTTP 404; cuerpo sin datos de B; evento "acceso denegado" |
| TC-009 | HU-005 / AC-005-02 | Ignorar empresa_id enviado por el cliente | Negativo | EP | ana.perez autenticada | 1. Crear borrador con empresa_id de B. 2. Consultar su empresa. | {"empresa_id":"EMP-B","tipo":"REQ-ADM"} | El borrador queda en A o se rechaza con 422; nunca en B |
| TC-010 | HU-005 / AC-005-02 | Separar archivos y exportaciones por empresa | Negativo | EP | Adjunto en B; usuario de A | 1. Pedir la clave de almacenamiento de B. 2. Exportar solicitudes en A. | Identificador de adjunto de B; formato CSV | 404 para el adjunto; el CSV solo contiene filas de A |

### HU-046: Registro de auditoría y accesos denegados

```gherkin
# language: es
Característica: Registro de auditoría y accesos denegados

  # Cubre CA1, CA2, CA4
  Escenario: AC-046-01 - Registro completo y sin secretos
    Dado un usuario autenticado
    Cuando ejecuta una operación auditable
    Entonces se registra un evento con empresa, usuario, fecha UTC, acción, entidad, id, resultado y correlación, sin secretos

  # Cubre CA3, CA5
  Escenario: AC-046-02 - Inalterabilidad y atomicidad
    Dado el registro de auditoría
    Cuando se intenta modificarlo o no puede escribirse
    Entonces la modificación se rechaza y la operación crítica se revierte

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-011 | HU-046 / AC-046-01 | Auditar inicio de sesión fallido | Positivo | EP | ana.perez Activo | 1. Iniciar con clave errónea. 2. Consultar auditoría. | ana.perez@andina.test / Clave-Errada-000 | Evento con resultado "fallo", fecha UTC e id de correlación; sin la clave |
| TC-012 | HU-046 / AC-046-01 | Auditar decisión y descarga | Positivo | Flujo E2E | Solicitud En revisión con adjunto | 1. Descargar adjunto. 2. Aprobar. 3. Consultar auditoría. | SOL-2026-000010, cotizacion.pdf | Dos eventos con todos los campos; sin contenido del archivo ni tokens |
| TC-013 | HU-046 / AC-046-02 | Rechazar edición y borrado de eventos | Negativo | EP | Existe al menos un evento | 1. Intentar UPDATE y DELETE con el rol de aplicación. 2. Intentar por API. | DELETE /api/v1/auditoria/{id} | Base de datos deniega; API responde 404 o 405 |
| TC-014 | HU-046 / AC-046-02 | Revertir aprobación si falla la auditoría | Negativo | Tabla de Decisión | Escritura de auditoría forzada a fallar en pruebas | 1. Aprobar la solicitud. 2. Consultar estado. | SOL-2026-000011 En revisión | HTTP 500; la solicitud sigue En revisión sin decisión registrada |

### HU-001: Inicio y cierre de sesión

```gherkin
# language: es
Característica: Inicio y cierre de sesión

  # Cubre CA1, CA2, CA4, CA7
  Esquema del escenario: AC-001-01 - Autenticación
    Dado el usuario <usuario> en estado <estado>
    Cuando inicia sesión con <clave>
    Entonces el resultado es <resultado>

    Ejemplos:
      | usuario | estado | clave | resultado |
      | ana.perez@andina.test | Activo | correcta | 200 |
      | ANA.PEREZ@andina.test | Activo | correcta | 200 |
      | ana.perez@andina.test | Activo | errónea | 401 genérico |
      | nadie@andina.test | inexistente | cualquiera | 401 genérico |
      | ex.usuario@andina.test | Inactivo | correcta | 401 con motivo |

  # Cubre CA3
  Escenario: AC-001-02 - Bloqueo y sesión
    Dado las reglas de sesión y bloqueo
    Cuando se superan sus límites
    Entonces la cuenta o la sesión se bloquea o expira

  # Cubre CA5, CA6
  Escenario: AC-001-03 - Cierre y protección de tokens
    Dado una sesión iniciada
    Cuando se cierra o se reutiliza un token de refresco rotado
    Entonces la sesión queda revocada y las cookies están protegidas

  # Cubre CA8, CA9, CA10
  Escenario: AC-001-04 - Inactividad
    Dado una sesión sin acciones de la persona
    Cuando se alcanzan 25 y 30 minutos
    Entonces se avisa y luego expira aunque haya consultas automáticas

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-015 | HU-001 / AC-001-01 | Iniciar sesión con credenciales correctas | Positivo | EP | Usuario semilla Activo en A | 1. Abrir inicio de sesión. 2. Ingresar datos. 3. Enviar. | ana.perez@andina.test / Clave-Prueba-2026! | HTTP 200; contexto de empresa A |
| TC-016 | HU-001 / AC-001-01 | Responder igual ante clave errónea y correo inexistente | Negativo | EP | Usuario semilla Activo | 1. Intentar con ambos. 2. Comparar respuestas. | ana.perez@andina.test / Mala-000000000 y nadie@andina.test / Mala-000000000 | Ambas HTTP 401 con el mismo mensaje |
| TC-017 | HU-001 / AC-001-01 | Denegar usuario inactivo o empresa no activa | Negativo | Tabla de Decisión | ex.usuario Inactivo; empresa C Suspendida | 1. Iniciar con clave correcta. 2. Repetir con clave errónea. | ex.usuario@andina.test; user@empresac.test | Motivo visible solo con clave correcta; mensaje genérico con clave errónea |
| TC-018 | HU-001 / AC-001-02 | Bloquear al quinto intento | Límite | BVA | Contador en 0 | 1. Fallar 4 veces e ingresar bien. 2. Reiniciar. 3. Fallar 5 veces e ingresar bien. | ana.perez, 4 y 5 fallos | Con 4 ingresa; con 5 queda bloqueada y recibe correo (diferido a HU-079) |
| TC-019 | HU-001 / AC-001-02 | Desbloquear al cumplirse 15 minutos | Límite | BVA | Cuenta bloqueada; reloj controlable | 1. Intentar a 14:59. 2. Intentar a 15:00. | Clave correcta | 14:59 denegado; 15:00 permitido |
| TC-020 | HU-001 / AC-001-02 | Limitar intentos por cuenta e IP | Límite | BVA | Sin intentos en el minuto | 1. Enviar 11 peticiones de autenticación en 60 s. | ana.perez desde 203.0.113.10 | La undécima devuelve 429 |
| TC-021 | HU-001 / AC-001-03 | Revocar al cerrar sesión | Positivo | EP | Sesión activa | 1. Cerrar sesión. 2. Usar el token de refresco anterior. | Token capturado antes de cerrar | 401 |
| TC-022 | HU-001 / AC-001-03 | Detectar reutilización de token rotado | Límite | BVA | Token T1 ya rotado a T2 | 1. Reusar T1 a los 9 s. 2. En otra sesión reusar a los 11 s. | Ventana de 10 s | 9 s aceptado; 11 s revoca la sesión completa |
| TC-023 | HU-001 / AC-001-03 | Validar atributos de cookies | Positivo | EP | Sesión iniciada | 1. Inspeccionar Set-Cookie. | Respuesta de login | HttpOnly, Secure y SameSite presentes |
| TC-024 | HU-001 / AC-001-04 | Avisar a los 25 minutos | Límite | BVA | Sesión activa; reloj controlable | 1. Esperar sin actuar 24:59 y 25:00. 2. Pulsar continuar. | Inactividad de 25:00 | Sin aviso a 24:59; aviso a 25:00; la sesión se extiende al continuar |
| TC-025 | HU-001 / AC-001-04 | Expirar a los 30 minutos pese al sondeo | Límite | BVA | Pestaña que solo consulta notificaciones | 1. Mantener abierta. 2. Actuar a 29:59 en una sesión y a 30:00 en otra. | Sondeo cada 60 s | 29:59 aceptado; 30:00 devuelve 401 y la renovación también |

### HU-075: Monitoreo y observabilidad

```gherkin
# language: es
Característica: Monitoreo y observabilidad

  # Cubre CA1, CA2, CA4
  Escenario: AC-075-01 - Logs, métricas y salud
    Dado el servicio en ejecución
    Cuando atiende peticiones
    Entonces emite logs correlacionados sin datos sensibles, métricas y estado de salud

  # Cubre CA3
  Escenario: AC-075-02 - Alertas
    Dado el umbral de errores o latencia
    Cuando se supera durante 5 minutos
    Entonces se genera una alerta

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-026 | HU-075 / AC-075-01 | Verificar logs sin datos sensibles | Negativo | EP | Logging activo | 1. Iniciar sesión. 2. Crear solicitud. 3. Buscar en logs. | Clave-Prueba-2026! e importe 1500.00 | Hay id de correlación; no aparecen clave, token ni datos personales |
| TC-027 | HU-075 / AC-075-01 | Reportar caída de la base en salud | Negativo | EP | Servicio activo | 1. Consultar salud. 2. Detener la base. 3. Consultar otra vez. | GET /api/v1/health | 200 y luego 503 indicando base de datos |
| TC-028 | HU-075 / AC-075-01 | Exponer métricas requeridas | Positivo | EP | Tráfico de prueba | 1. Generar 100 peticiones. 2. Revisar panel. | 100 GET de listados | Disponibilidad, p95, tasa de error y colas visibles |
| TC-029 | HU-075 / AC-075-02 | Alertar en el umbral de errores | Límite | BVA | Alertas configuradas en pruebas | 1. Inyectar 5xx al 2 % por 5 min. 2. Repetir al 2.5 %. | Tasas 2.0 % y 2.5 % | Sin alerta al 2.0 %; alerta al 2.5 % |
| TC-030 | HU-075 / AC-075-01 | Reportar caída del almacenamiento en salud | Negativo | EP | Servicio y base activos | 1. Cortar el almacenamiento. 2. Consultar salud. | GET /api/v1/health | 503 indicando almacenamiento |

### HU-074: Respaldos y recuperación

```gherkin
# language: es
Característica: Respaldos y recuperación

  # Cubre CA1, CA2, CA3
  Escenario: AC-074-01 - Restauración dentro de objetivos
    Dado respaldos cifrados en ubicación separada
    Cuando se restaura a un punto en el tiempo
    Entonces se pierde como máximo 1 hora y se recupera en 4 horas

  # Cubre CA4
  Escenario: AC-074-02 - Aviso de fallo
    Dado un respaldo programado
    Cuando falla
    Entonces se genera una alerta

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-031 | HU-074 / AC-074-01 | Restaurar a un punto en el tiempo | Positivo | Flujo E2E | Datos escritos a las 10:00 y 10:45; fallo simulado a las 11:00 | 1. Restaurar en entorno aislado. 2. Medir tiempo. 3. Comparar datos y archivos. | Punto objetivo 10:59 | Datos de 10:00 y 10:45 presentes; duración ≤ 4 h |
| TC-032 | HU-074 / AC-074-01 | Verificar cifrado, ubicación y retención | Positivo | EP | Respaldos de más de 30 días simulados | 1. Revisar configuración y contenidos. | Respaldos de 29, 30 y 31 días | Cifrados, en ubicación distinta; se conservan 30 días |
| TC-033 | HU-074 / AC-074-02 | Alertar respaldo fallido | Negativo | EP | Destino sin permisos en pruebas | 1. Ejecutar respaldo. | Credencial de escritura revocada | Alerta generada y registrada |

### HU-076: Rendimiento y capacidad

```gherkin
# language: es
Característica: Rendimiento y capacidad

  # Cubre CA1
  Escenario: AC-076-01 - Tiempos bajo carga
    Dado 500 usuarios concurrentes y datos de 100 empresas
    Cuando usan listados, detalle, envío y decisión
    Entonces el p95 es de 3 segundos o menos

  # Cubre CA2, CA3
  Escenario: AC-076-02 - Escalado y procesos en segundo plano
    Dado dos instancias de la aplicación
    Cuando se procesa una sesión o una tarea pesada
    Entonces cualquiera atiende la petición y lo pesado no bloquea

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-034 | HU-076 / AC-076-01 | Medir p95 con carga objetivo | Positivo | Flujo E2E | Entorno equivalente a producción; datos cargados | 1. Ejecutar prueba de carga 30 min. | 500 usuarios virtuales, 20000 cuentas | p95 ≤ 3 s por operación y errores < 2 % |
| TC-035 | HU-076 / AC-076-02 | Atender sesión desde cualquier instancia | Positivo | EP | Dos instancias sin afinidad | 1. Iniciar en una. 2. Operar en la otra. 3. Apagar la primera. | ana.perez | La sesión continúa |
| TC-036 | HU-076 / AC-076-02 | Procesar exportación grande en segundo plano | Límite | BVA | 5000 y 5001 solicitudes filtrables | 1. Exportar ambas. | 5000 y 5001 filas | 5001 se procesa en segundo plano y la interfaz responde |

### HU-079: Servicio de envío de correo

```gherkin
# language: es
Característica: Servicio de envío de correo

  # Cubre CA1, CA2, CA3, CA4
  Escenario: AC-079-01 - Envío confiable
    Dado un evento que requiere correo
    Cuando se procesa
    Entonces se envía una sola vez, de forma asíncrona, con reintentos y sin destinatarios reales fuera de producción

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-037 | HU-079 / AC-079-01 | Reintentar y registrar fallo definitivo | Negativo | EP | Proveedor simulado siempre falla | 1. Emitir evento. 2. Observar intentos. | Evento INV-0001 | 1 envío y 3 reintentos con espera creciente; queda Fallido; la operación de origen persiste |
| TC-038 | HU-079 / AC-079-01 | Evitar correos duplicados | Negativo | EP | Proveedor simulado | 1. Emitir dos veces la misma clave. | Clave evento SOL-2026-000001:por-aprobar | Un solo correo |
| TC-039 | HU-079 / AC-079-01 | Bloquear destinatarios reales en pruebas | Negativo | EP | Entorno de pruebas; credencial en gestor de secretos | 1. Enviar a un dominio externo. | persona@example.com | Se captura en el simulador; no sale al exterior; la credencial no está en el código |

### HU-052: Recuperación y cambio de contraseña

```gherkin
# language: es
Característica: Recuperación y cambio de contraseña

  # Cubre CA1, CA2
  Escenario: AC-052-01 - Recuperación
    Dado una solicitud de recuperación
    Cuando se usa el enlace
    Entonces vale una sola vez durante 30 minutos y la respuesta no revela cuentas

  # Cubre CA3, CA4
  Escenario: AC-052-02 - Cambio de contraseña
    Dado una persona autenticada
    Cuando cambia su contraseña
    Entonces cumple la política, se cierran otras sesiones y recibe aviso

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-040 | HU-052 / AC-052-01 | Usar enlace dentro y fuera de plazo | Límite | BVA | Enlace emitido; reloj controlable | 1. Abrir a 29:59. 2. Con otro enlace abrir a 30:01. | Nueva clave Nueva-Clave-2026! | 29:59 aceptado; 30:01 rechazado |
| TC-041 | HU-052 / AC-052-01 | Invalidar enlaces anteriores y usados | Negativo | EP | Dos solicitudes seguidas | 1. Usar el primero. 2. Usar el segundo. 3. Reusar el segundo. | Enlaces E1 y E2 | E1 rechazado; E2 aceptado una vez; reuso rechazado |
| TC-042 | HU-052 / AC-052-01 | No revelar existencia del correo | Negativo | EP | Sin sesión | 1. Pedir recuperación para ambos. | ana.perez@andina.test y nadie@andina.test | Misma respuesta y código 200 |
| TC-043 | HU-052 / AC-052-02 | Validar longitud de contraseña | Límite | BVA | Sesión activa | 1. Cambiar con cada longitud. | 11, 12, 128 y 129 caracteres | 11 y 129 rechazadas con 422; 12 y 128 aceptadas |
| TC-044 | HU-052 / AC-052-02 | Rechazar contraseña comprometida o clave actual errónea | Negativo | Tabla de Decisión | Sesión activa | 1. Cambiar con cada combinación. | password123456 como nueva; actual errónea | 422 en ambos casos; contraseña sin cambios |
| TC-045 | HU-052 / AC-052-02 | Cerrar otras sesiones y avisar | Positivo | Flujo E2E | Sesiones en PC y móvil | 1. Cambiar desde PC. 2. Actuar en móvil. | Nueva-Clave-2026! | Móvil recibe 401; correo de aviso |

### HU-053: Segundo factor de autenticación

```gherkin
# language: es
Característica: Segundo factor de autenticación

  # Cubre CA1, CA6
  Escenario: AC-053-01 - Obligatoriedad
    Dado un rol con MFA obligatorio
    Cuando la persona accede
    Entonces debe configurar TOTP antes de continuar

  # Cubre CA2, CA3
  Escenario: AC-053-02 - Códigos
    Dado MFA activo
    Cuando se usa un código TOTP o de recuperación
    Entonces cada código sirve una sola vez

  # Cubre CA4, CA5
  Escenario: AC-053-03 - Restablecimiento
    Dado la pérdida del segundo factor
    Cuando lo restablece quien está autorizado
    Entonces queda auditado

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-046 | HU-053 / AC-053-01 | Exigir MFA al primer acceso de administrador | Positivo | EP | admin.a sin MFA | 1. Iniciar sesión. 2. Intentar abrir usuarios sin configurar. | admin.a@andina.test | Redirige a configurar; la API devuelve 403 hasta completar |
| TC-047 | HU-053 / AC-053-01 | Exigir MFA al asignar el rol | Positivo | Tabla de Decisión | luis.rojas sin MFA y sin rol administrador | 1. Asignar rol. 2. Iniciar sesión. | Rol Administrador empresarial | Pide configurar MFA en el siguiente acceso |
| TC-048 | HU-053 / AC-053-02 | Impedir reuso de TOTP | Negativo | EP | MFA activo | 1. Ingresar con un código. 2. Cerrar. 3. Repetirlo en la misma ventana. | Código 6 dígitos vigente | Segundo uso rechazado |
| TC-049 | HU-053 / AC-053-02 | Usar código de recuperación una vez y bloquear por fallos | Negativo | EP | Códigos entregados | 1. Usar un código dos veces. 2. Fallar TOTP 5 veces. | Código de recuperación 1; 000000 | Segundo uso rechazado; quinto fallo bloquea; códigos almacenados con hash |
| TC-050 | HU-053 / AC-053-03 | Restablecer MFA del único administrador | Positivo | Tabla de Decisión | admin.a es el único y perdió el factor | 1. Verificar identidad. 2. Superadministrador restablece con motivo. | Motivo "Pérdida de teléfono" | MFA restablecido y auditado; sin motivo se rechaza |
| TC-051 | HU-053 / AC-053-03 | Restablecer MFA de un usuario por un administrador | Positivo | Tabla de Decisión | luis.rojas con MFA activo | 1. Intentar como ana.perez. 2. Restablecer como admin.a. | Usuario luis.rojas | ana.perez recibe 403; admin.a lo restablece y queda auditado |

### HU-086: Instalación y recuperación del Superadministrador

```gherkin
# language: es
Característica: Instalación y recuperación del Superadministrador

  # Cubre CA1, CA2, CA3
  Escenario: AC-086-01 - Instalación inicial
    Dado una plataforma sin Superadministrador
    Cuando se ejecuta el comando de instalación
    Entonces se crea una sola cuenta sin contraseña por defecto

  # Cubre CA4, CA5, CA8
  Escenario: AC-086-02 - Mínimo de dos cuentas
    Dado dos Superadministradores activos
    Cuando se intenta dejar menos de dos
    Entonces se rechaza

  # Cubre CA6, CA7
  Escenario: AC-086-03 - Recuperación
    Dado una pérdida de acceso
    Cuando se sigue el procedimiento
    Entonces se recupera con auditoría

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-052 | HU-086 / AC-086-01 | Crear una sola cuenta con ejecuciones simultáneas | Negativo | EP | Base sin Superadministrador | 1. Ejecutar dos comandos a la vez. | super1@nexus.test | Exactamente una cuenta; la otra ejecución falla |
| TC-053 | HU-086 / AC-086-01 | Reemitir activación pendiente | Negativo | Tabla de Decisión | Cuenta creada sin activar | 1. Ejecutar de nuevo. 2. Usar enlace viejo y nuevo. 3. Activar. 4. Ejecutar otra vez. | super1@nexus.test | Enlace viejo inválido; tras activar el comando no hace nada; MFA obligatorio; sin clave por defecto |
| TC-054 | HU-086 / AC-086-02 | Crear el segundo desde la plataforma | Positivo | Flujo E2E | super1 activo | 1. Invitar super2. 2. Activar con MFA. | super2@nexus.test | Dos cuentas activas |
| TC-055 | HU-086 / AC-086-02 | Impedir bajar de dos | Límite | BVA | Exactamente 2 y luego 3 activos | 1. Desactivar uno en cada escenario. 2. Bloquear temporalmente uno por fallos. | super2@nexus.test | Con 2 se rechaza; con 3 se permite; el bloqueo temporal no cambia el conteo |
| TC-056 | HU-086 / AC-086-03 | Recuperar cuenta de otro Superadministrador | Positivo | EP | super1 y super2 | 1. super1 restablece MFA de super2 con motivo. | Motivo "Dispositivo extraviado" | Restablecido y auditado |
| TC-057 | HU-086 / AC-086-03 | Ensayar pérdida de todas las cuentas | Positivo | Flujo E2E | Procedimiento documentado; entorno de pruebas | 1. Ejecutarlo con las dos personas designadas. | Responsables de operaciones y de seguridad | Acceso recuperado y auditado |

### HU-003: Registro y mantenimiento de empresas

```gherkin
# language: es
Característica: Registro y mantenimiento de empresas

  # Cubre CA1, CA3, CA6
  Esquema del escenario: AC-003-01 - Datos obligatorios y formatos
    Dado el Superadministrador autenticado
    Cuando registra una empresa con <campo> = <valor>
    Entonces el sistema <resultado>

    Ejemplos:
      | campo | valor | resultado |
      | moneda | PEN | la acepta |
      | moneda | XXQ | la rechaza |
      | zona horaria | America/Lima | la acepta |
      | zona horaria | Lima | la rechaza |
      | teléfono | +51987654321 | lo acepta |
      | teléfono | 987654321 | lo rechaza |

  # Cubre CA2
  Escenario: AC-003-02 - Identificador tributario
    Dado una empresa de Perú
    Cuando se registra su RUC
    Entonces debe tener 11 dígitos y ser único por país

  # Cubre CA4, CA5, CA7
  Escenario: AC-003-03 - Efectos del alta y cambios
    Dado una empresa registrada
    Cuando se consulta o modifica
    Entonces tiene roles y módulos iniciales y respeta las restricciones

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-058 | HU-003 / AC-003-01 | Registrar empresa completa | Positivo | Flujo E2E | super1 con MFA | 1. Completar formulario. 2. Guardar. | Comercial Andina SAC, 20123456789, PE, Av. Arequipa 100, PEN, America/Lima, contacto@andina.test, +51987654321 | HTTP 201; empresa Activa |
| TC-059 | HU-003 / AC-003-01 | Rechazar campos obligatorios vacíos | Negativo | EP | super1 autenticado | 1. Omitir cada campo por turno. 2. Enviar solo espacios. | Razón social "   " | 422 señalando el campo |
| TC-060 | HU-003 / AC-003-02 | Validar longitud del RUC | Límite | BVA | super1 autenticado | 1. Registrar con cada valor. | 2012345678, 20123456789, 201234567890, 2012345678A | Solo el de 11 dígitos se acepta |
| TC-061 | HU-003 / AC-003-02 | Rechazar RUC duplicado en el país | Negativo | EP | Existe 20123456789 en PE | 1. Registrar otra empresa con el mismo. | 20123456789 | 409; no se crea |
| TC-062 | HU-003 / AC-003-03 | Crear roles y módulos iniciales | Positivo | EP | Empresa recién creada | 1. Consultar roles y módulos. | Empresa A | 9 roles de la sección 3 y módulos del MVP habilitados |
| TC-063 | HU-003 / AC-003-03 | Restringir moneda y contacto | Negativo | Tabla de Decisión | Empresa con una solicitud con importe | 1. Cambiar moneda a USD. 2. admin.a intenta cambiar el teléfono. | USD; +51911111111 | Ambos rechazados (409 y 403); super1 sí cambia el contacto |

### HU-054: Alta del primer Administrador empresarial

```gherkin
# language: es
Característica: Alta del primer Administrador empresarial

  # Cubre CA1, CA2
  Escenario: AC-054-01 - Invitación
    Dado una invitación de administrador
    Cuando se acepta dentro de 72 horas
    Entonces define contraseña y MFA

  # Cubre CA3
  Escenario: AC-054-02 - Último administrador
    Dado una empresa con un solo administrador activo
    Cuando se intenta quitarlo
    Entonces se rechaza

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-064 | HU-054 / AC-054-01 | Aceptar invitación en el límite | Límite | BVA | Invitación emitida; reloj controlable | 1. Aceptar a 71:59. 2. Con otra aceptar a 72:01. | admin.a@andina.test | 71:59 aceptada con contraseña y MFA; 72:01 rechazada |
| TC-065 | HU-054 / AC-054-01 | Invalidar invitación reenviada o usada | Negativo | EP | Invitación I1 | 1. Reenviar (I2). 2. Usar I1. 3. Usar I2 dos veces. | I1 e I2 | Solo I2 funciona una vez |
| TC-066 | HU-054 / AC-054-02 | Conservar al último administrador | Negativo | Tabla de Decisión | Un administrador activo | 1. Quitarle el rol. 2. Desactivarlo. | admin.a | 409 en ambos |

### HU-004: Activar, suspender y desactivar empresas

```gherkin
# language: es
Característica: Activar, suspender y desactivar empresas

  # Cubre CA1, CA4
  Esquema del escenario: AC-004-01 - Transiciones
    Dado una empresa en estado <origen>
    Cuando se cambia a <destino>
    Entonces el resultado es <resultado>

    Ejemplos:
      | origen | destino | resultado |
      | Activa | Suspendida | permitido |
      | Suspendida | Activa | permitido |
      | Activa | Desactivada | permitido |
      | Desactivada | Suspendida | 409 |
      | Desactivada | Activa | permitido con motivo |

  # Cubre CA2, CA3
  Escenario: AC-004-02 - Efectos de la suspensión
    Dado usuarios conectados y plazos en curso
    Cuando se suspende la empresa
    Entonces se revocan sesiones y se pausan plazos y correos

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-067 | HU-004 / AC-004-01 | Validar transiciones y motivo | Positivo | Tabla de Decisión | super1; empresa C | 1. Ejecutar cada transición de la tabla. 2. Omitir motivo en una. | Motivo "Falta de pago" | Según la tabla; sin motivo 422; todo auditado y sin borrar datos |
| TC-068 | HU-004 / AC-004-02 | Cortar sesiones al suspender | Positivo | Flujo E2E | ana.perez conectada | 1. Suspender A. 2. ana.perez actúa. | Empresa A | 401 en la siguiente petición |
| TC-069 | HU-004 / AC-004-02 | Pausar y reanudar plazos | Límite | BVA | Etapa con plazo de 24 h y 10 h transcurridas | 1. Suspender 48 h. 2. Reactivar. | Plazo 24 h | Quedan 14 h; sin correos durante la suspensión |

### HU-006: Módulos y parámetros por empresa

```gherkin
# language: es
Característica: Módulos y parámetros por empresa

  # Cubre CA1, CA3, CA4
  Escenario: AC-006-01 - Módulos
    Dado un módulo habilitado con procesos abiertos
    Cuando el Superadministrador lo deshabilita
    Entonces ve el conteo, se oculta y sus endpoints devuelven 403 sin borrar datos

  # Cubre CA2, CA5
  Escenario: AC-006-02 - Parámetros
    Dado el Administrador empresarial
    Cuando define parámetros
    Entonces se aceptan solo valores válidos

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-070 | HU-006 / AC-006-01 | Restringir cambio de módulos | Negativo | EP | admin.a autenticado | 1. Intentar deshabilitar un módulo. | Módulo Solicitudes | 403 |
| TC-071 | HU-006 / AC-006-01 | Deshabilitar con procesos abiertos | Positivo | Flujo E2E | 3 solicitudes abiertas | 1. super1 deshabilita. 2. Consultar menú y API. 3. Rehabilitar. | Módulo Solicitudes | Muestra 3; 403; datos intactos al rehabilitar |
| TC-072 | HU-006 / AC-006-02 | Validar prefijo | Límite | BVA | admin.a autenticado | 1. Guardar cada prefijo. | A, AB, ABCDEFGHIJ, ABCDEFGHIJK, "", SOL-1, sol | Solo AB y ABCDEFGHIJ aceptados |
| TC-073 | HU-006 / AC-006-02 | Validar logo | Límite | BVA | admin.a autenticado | 1. Subir cada archivo. | PNG 1 MB, PNG 1 MB + 1 byte, GIF 10 KB | Solo el PNG de 1 MB aceptado |
| TC-074 | HU-006 / AC-006-02 | Validar zona horaria y aprobador de respaldo | Negativo | EP | admin.a autenticado | 1. Guardar cada valor. | Zona horaria Lima; respaldo ex.usuario (Inactivo) y carlos.diaz (solo Auditor) | 422 en los tres; parámetros sin cambios |

### HU-012: Áreas, cargos y jerarquías

```gherkin
# language: es
Característica: Áreas, cargos y jerarquías

  # Cubre CA1, CA3
  Escenario: AC-012-01 - Estructura sin ciclos
    Dado el organigrama
    Cuando se crean áreas o cargos
    Entonces se respetan 6 niveles, unicidad y ausencia de ciclos

  # Cubre CA2, CA4, CA5
  Escenario: AC-012-02 - Jefaturas y desactivación
    Dado un área con jefatura y procesos
    Cuando cambia o se intenta desactivar
    Entonces se trasladan etapas o se impide

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-075 | HU-012 / AC-012-01 | Limitar profundidad del árbol | Límite | BVA | Árbol con 5 niveles | 1. Crear nivel 6. 2. Crear nivel 7. | Área "Soporte N6" y "Soporte N7" | Nivel 6 creado; nivel 7 rechazado |
| TC-076 | HU-012 / AC-012-01 | Rechazar ciclos y duplicados | Negativo | EP | Gerencia > Operaciones > Logística | 1. Poner Gerencia bajo Logística. 2. Duplicar Logística. 3. Crear ciclo de cargos. | Nombres indicados | 422 o 409 sin cambios |
| TC-077 | HU-012 / AC-012-02 | Asignar jefatura solo a usuarios activos | Negativo | EP | ex.usuario Inactivo | 1. Asignar como jefe de Operaciones. | ex.usuario@andina.test | Rechazado |
| TC-078 | HU-012 / AC-012-02 | Impedir desactivar área en uso | Negativo | Tabla de Decisión | Área con usuario, subárea o proceso abierto | 1. Desactivar en cada condición. | Área Operaciones | 409 en las tres |
| TC-079 | HU-012 / AC-012-02 | Trasladar etapas al nuevo jefe | Positivo | Tabla de Decisión | Dos etapas abiertas de luis.rojas, una reasignada manualmente a maria.gomez | 1. Cambiar jefe a pedro.salas. | Área Operaciones | La etapa por jerarquía pasa a pedro.salas; la manual permanece |

### HU-009: Roles y permisos

```gherkin
# language: es
Característica: Roles y permisos

  # Cubre CA1, CA2, CA3
  Escenario: AC-009-01 - Permisos efectivos
    Dado un usuario con uno o varios roles
    Cuando consulta registros
    Entonces prevalece el alcance más amplio y el área incluye subáreas

  # Cubre CA4, CA5, CA6
  Escenario: AC-009-02 - Cambios de permisos
    Dado un cambio en roles
    Cuando se aplica
    Entonces rige desde la siguiente petición sin autoconcesión

  # Cubre CA7, CA8
  Escenario: AC-009-03 - Auditor
    Dado un usuario solo Auditor
    Cuando intenta escribir
    Entonces recibe 403 y queda auditado

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-080 | HU-009 / AC-009-01 | Combinar alcances de dos roles | Positivo | Tabla de Decisión | luis.rojas: Colaborador (P) y Jefe (Ar) de Operaciones con subárea Logística | 1. Listar solicitudes. | Solicitudes propias, de Operaciones, Logística y Finanzas | Ve propias, Operaciones y Logística; no Finanzas |
| TC-081 | HU-009 / AC-009-02 | Aplicar revocación inmediata | Positivo | EP | luis.rojas con token vigente | 1. Quitar rol Jefe. 2. Listar de nuevo. | Mismo token | Solo ve las propias |
| TC-082 | HU-009 / AC-009-02 | Impedir modificar roles propios y borrar rol en uso | Negativo | Tabla de Decisión | admin.a autenticado | 1. Editar sus propios roles. 2. Eliminar un rol con usuarios. | Rol Analista | 403 y 409 |
| TC-083 | HU-009 / AC-009-03 | Mantener Auditor en solo lectura | Negativo | EP | carlos.diaz solo Auditor | 1. Crear solicitud por API. 2. admin.a agrega permiso de crear al rol. | POST /api/v1/solicitudes | 403 auditado; el rol del sistema no se puede editar |
| TC-084 | HU-009 / AC-009-02 | Impedir otorgarse permisos que no se tienen | Negativo | EP | rosa.quispe puede gestionar roles pero no exportar | 1. Crear un rol con exportar. 2. Asignárselo. | Rol Exportador con solicitudes.exportar de empresa | 403; sin cambios en sus permisos |

### HU-008: Gestión e invitación de usuarios

```gherkin
# language: es
Característica: Gestión e invitación de usuarios

  # Cubre CA1, CA2, CA3, CA7
  Escenario: AC-008-01 - Alta e invitación
    Dado el Administrador empresarial
    Cuando invita a una persona
    Entonces se valida el correo, se asigna el rol base y la invitación puede anularse

  # Cubre CA4, CA5, CA6, CA8
  Escenario: AC-008-02 - Desactivación
    Dado un usuario con responsabilidades
    Cuando se desactiva
    Entonces se advierten pendientes, se revocan sesiones y se protege al último administrador

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-085 | HU-008 / AC-008-01 | Invitar usuario | Positivo | Flujo E2E | admin.a | 1. Completar datos. 2. Enviar. 3. Aceptar invitación. | Rosa Quispe, rosa.quispe@andina.test, Operaciones, Analista | Estado Invitado y luego Activo, con rol Colaborador |
| TC-086 | HU-008 / AC-008-01 | Rechazar correo de otra empresa sin revelarla | Negativo | EP | user.b@sur.test existe en B | 1. Invitarlo desde A. | USER.B@sur.test | 409 sin nombrar la empresa |
| TC-087 | HU-008 / AC-008-01 | Anular invitación pendiente | Positivo | EP | Invitación vigente | 1. Anular. 2. Usar el enlace. | rosa.quispe | Enlace rechazado |
| TC-088 | HU-008 / AC-008-02 | Advertir jefaturas y permitir baja urgente | Positivo | Tabla de Decisión | luis.rojas jefe y respaldo | 1. Desactivar. 2. Declarar baja urgente sin motivo y con motivo. | Motivo "Cese inmediato" | Lista pendientes; sin motivo se rechaza; con motivo desactiva y deja alerta |
| TC-089 | HU-008 / AC-008-02 | Proteger al último administrador ante concurrencia | Negativo | EP | Dos administradores | 1. Cada uno desactiva al otro a la vez. | admin.a y admin.a2 | Solo prospera una operación |
| TC-090 | HU-008 / AC-008-02 | Reactivar sin heredar sesiones | Positivo | EP | Usuario bloqueado con sesión previa | 1. Desactivar. 2. Reactivar. 3. Usar token antiguo. | rosa.quispe | 401 con el token antiguo; historial conservado |

### HU-010: Revocación de sesiones y bloqueo

```gherkin
# language: es
Característica: Revocación de sesiones y bloqueo

  # Cubre CA1, CA3, CA4, CA5
  Escenario: AC-010-01 - Revocar sesiones
    Dado una sesión activa
    Cuando el administrador la revoca con confirmación
    Entonces la siguiente petición da 401 y puede volver a ingresar

  # Cubre CA2, CA6, CA7, CA8
  Escenario: AC-010-02 - Bloqueo manual
    Dado un usuario Activo o bloqueado temporalmente
    Cuando se bloquea manualmente
    Entonces no puede ingresar y se protegen administradores

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-091 | HU-010 / AC-010-01 | Revocar con token vigente | Positivo | EP | rosa.quispe conectada | 1. Revocar y confirmar. 2. Actuar. 3. Volver a ingresar. | Token emitido hace 1 min | 401 inmediato y auditado; nuevo ingreso permitido |
| TC-092 | HU-010 / AC-010-02 | Bloquear y desbloquear | Positivo | Tabla de Decisión | Usuario Activo y otro con bloqueo temporal | 1. Bloquear ambos. 2. Esperar 15 min. 3. Desbloquear. | rosa.quispe | No ingresan aun pasado el tiempo; ingresan tras desbloquear |
| TC-093 | HU-010 / AC-010-02 | Impedir autobloqueo y bloqueo del último administrador | Negativo | Tabla de Decisión | Uno y dos administradores | 1. Bloquearse. 2. Bloqueos mutuos simultáneos. | admin.a, admin.a2 | Autobloqueo rechazado; queda al menos un administrador |

### HU-002: Navegación según módulos y permisos

```gherkin
# language: es
Característica: Navegación según módulos y permisos

  # Cubre CA1, CA2, CA3
  Escenario: AC-002-01 - Menú y acceso directo
    Dado un usuario con permisos limitados
    Cuando navega o llama a una URL no permitida
    Entonces solo ve lo permitido y el acceso directo se deniega

  # Cubre CA4
  Escenario: AC-002-02 - Uso móvil
    Dado una pantalla de 360 px
    Cuando consulta y aprueba
    Entonces puede completar la tarea

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-094 | HU-002 / AC-002-01 | Mostrar menú según rol | Positivo | EP | ana.perez Colaborador | 1. Iniciar sesión. 2. Revisar menú y encabezado. | ana.perez | Sin Configuración ni Auditoría; perfil y notificaciones presentes |
| TC-095 | HU-002 / AC-002-01 | Denegar URL directa | Negativo | EP | ana.perez | 1. Abrir configuración de usuarios por URL. | /configuracion/usuarios | 403 según D-09 y evento auditado |
| TC-096 | HU-002 / AC-002-02 | Aprobar desde 360 px | Positivo | Flujo E2E | Etapa asignada a luis.rojas | 1. Abrir en 360 px. 2. Revisar. 3. Aprobar. | Ancho 360 px | Sin desplazamiento horizontal ni controles ocultos |

### HU-017: Tipos de solicitud y formularios

```gherkin
# language: es
Característica: Tipos de solicitud y formularios

  # Cubre CA1, CA2, CA3, CA6
  Escenario: AC-017-01 - Definición de formularios
    Dado el Administrador empresarial
    Cuando define campos y adjuntos
    Entonces se respetan tipos, límites y moneda

  # Cubre CA4, CA5
  Escenario: AC-017-02 - Versiones y desactivación
    Dado un tipo con solicitudes
    Cuando se edita o desactiva
    Entonces las abiertas conservan su versión

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-097 | HU-017 / AC-017-01 | Crear tipo con todos los campos | Positivo | EP | admin.a | 1. Agregar un campo por tipo. 2. Definir adjunto obligatorio. 3. Guardar. | "Requerimiento administrativo": texto, texto largo, número, importe, fecha, lista, casilla | Tipo creado versión 1 |
| TC-098 | HU-017 / AC-017-01 | Limitar cantidad de campos | Límite | BVA | Tipo con 49 campos | 1. Agregar el 50. 2. Agregar el 51. | Campos C50 y C51 | 50 aceptado; 51 rechazado |
| TC-099 | HU-017 / AC-017-01 | Rechazar dos importes principales | Negativo | EP | Tipo con un importe principal | 1. Marcar un segundo. | Campo "Importe adicional" | 422 |
| TC-100 | HU-017 / AC-017-01 | Exigir tipo de cambio | Límite | BVA | Moneda base PEN | 1. Enviar importe en USD con cada tipo de cambio. | USD 100.00 con vacío, 0, -1, 3.75 | Solo 3.75 aceptado |
| TC-101 | HU-017 / AC-017-02 | Conservar versión en solicitudes abiertas | Positivo | Tabla de Decisión | SOL-2026-000001 con versión 1 | 1. Editar tipo. 2. Abrir la anterior. 3. Desactivar. 4. Intentar nueva. | Campo nuevo "Proyecto" | La anterior sin el campo; no se crean nuevas tras desactivar |
| TC-102 | HU-017 / AC-017-01 | Validar mínimo y máximo de un campo | Límite | BVA | Tipo activo con campo número de mínimo 1 y máximo 10 | 1. Enviar una solicitud con cada valor. | 0, 1, 10, 11 | 1 y 10 aceptados; 0 y 11 devuelven 422 |

### HU-019: Flujos de aprobación

```gherkin
# language: es
Característica: Flujos de aprobación

  # Cubre CA1, CA2, CA3
  Escenario: AC-019-01 - Configuración y activación
    Dado un tipo de solicitud
    Cuando se configura el flujo
    Entonces admite 1 o 2 etapas con aprobadores resolubles

  # Cubre CA4, CA5
  Escenario: AC-019-02 - Versionado y requisito de envío
    Dado un flujo
    Cuando cambia o falta
    Entonces lo abierto conserva su versión y sin flujo no se envía

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-103 | HU-019 / AC-019-01 | Limitar etapas en R1 | Límite | BVA | admin.a | 1. Guardar con 0, 1, 2 y 3 etapas. | Aprobador luis.rojas | Solo 1 y 2 aceptadas |
| TC-104 | HU-019 / AC-019-01 | Rechazar activación con aprobadores no válidos | Negativo | Tabla de Decisión | Usuario inactivo, Auditor puro y rol sin miembros | 1. Activar con cada uno. | ex.usuario, carlos.diaz, rol "Gerente" vacío | 422 en los tres |
| TC-105 | HU-019 / AC-019-01 | Resolver aprobador por rol de área | Positivo | EP | Jefes en Operaciones y Finanzas | 1. Enviar desde Operaciones. | Rol Jefe de área limitado al área | Solo el de Operaciones recibe la etapa |
| TC-106 | HU-019 / AC-019-02 | Versionar flujo | Positivo | EP | Solicitud abierta con flujo v1 | 1. Cambiar a v2. 2. Revisar abierta y nueva. | Agregar segunda etapa | Abierta sigue v1; nueva usa v2 |
| TC-107 | HU-019 / AC-019-02 | Impedir envío sin flujo activo | Negativo | EP | Tipo sin flujo | 1. Enviar solicitud. | Tipo "Permiso" | 422; permanece en Borrador |

### HU-013: Resolución de aprobadores

```gherkin
# language: es
Característica: Resolución de aprobadores

  # Cubre CA1, CA2, CA3, CA4
  Esquema del escenario: AC-013-01 - Resolución y escalamiento
    Dado una etapa por jerarquía
    Cuando <condicion>
    Entonces decide <aprobador>

    Ejemplos:
      | condicion | aprobador |
      | el jefe del área es elegible sin rol de jefe | el jefe del área |
      | el solicitante es el jefe del área | el jefe del área superior |
      | no hay jefe en la cadena | el aprobador de respaldo |
      | tampoco hay respaldo | nadie, queda sin aprobador |
      | el jefe ya decidió la etapa anterior | el siguiente en el escalamiento |

  # Cubre CA5, CA6, CA7, CA8
  Escenario: AC-013-02 - Cambios con etapa abierta
    Dado una etapa abierta
    Cuando cambia la elegibilidad o la jefatura
    Entonces se resuelve de nuevo salvo bloqueo temporal o reasignación manual

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-108 | HU-013 / AC-013-01 | Recorrer la tabla de escalamiento | Positivo | Tabla de Decisión | Operaciones bajo Gerencia; respaldo definido | 1. Preparar cada condición. 2. Enviar solicitud. | ana.perez; luis.rojas; maria.gomez; respaldo pedro.salas | Aprobador según la tabla; aviso al administrador en "sin aprobador" |
| TC-109 | HU-013 / AC-013-01 | Impedir autoaprobación del respaldo | Negativo | EP | Solicitante es el respaldo y no hay jefes | 1. Enviar. | pedro.salas | Etapa sin aprobador |
| TC-110 | HU-013 / AC-013-02 | No desviar por bloqueo temporal | Negativo | EP | Etapa de luis.rojas | 1. Fallar 5 veces con su correo. 2. Revisar etapa. 3. Revisar tras bloqueo manual. | luis.rojas@andina.test | Con bloqueo temporal no cambia; con manual se reasigna |
| TC-111 | HU-013 / AC-013-02 | Resolver al desactivar sin reiniciar plazo | Positivo | Tabla de Decisión | Plazo 24 h con 10 h transcurridas | 1. Desactivar al aprobador. | luis.rojas | Pasa al superior; quedan 14 h; notificado |
| TC-112 | HU-013 / AC-013-02 | Decidir mientras cambia el jefe | Negativo | EP | Etapa abierta | 1. Aprobar y cambiar jefe a la vez. | luis.rojas / pedro.salas | Prospera lo primero; lo otro recibe 409 |

### HU-034: Carga y descarga de adjuntos

```gherkin
# language: es
Característica: Carga y descarga de adjuntos

  # Cubre CA1, CA7
  Esquema del escenario: AC-034-01 - Validación de archivos
    Dado un borrador
    Cuando se adjunta <archivo>
    Entonces el sistema <resultado>

    Ejemplos:
      | archivo | resultado |
      | PDF de 10 MB | lo acepta |
      | PDF de 10 MB + 1 byte | lo rechaza |
      | PDF de 0 bytes | lo rechaza |
      | EXE renombrado a .pdf | lo rechaza |
      | DOCX con macros | lo rechaza |

  # Cubre CA2, CA3, CA4
  Escenario: AC-034-02 - Almacenamiento y descarga
    Dado un adjunto almacenado
    Cuando se descarga
    Entonces exige permiso, enlace temporal y análisis aprobado

  # Cubre CA5, CA6
  Escenario: AC-034-03 - Estados e interrupciones
    Dado una solicitud en un estado
    Cuando se modifica el adjunto
    Entonces solo se permite en Borrador u Observada

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-113 | HU-034 / AC-034-01 | Validar tamaño y contenido | Límite | BVA | Borrador de ana.perez | 1. Subir cada archivo de la tabla. | 10 MB = 10485760 bytes; factura.pdf que es EXE; macro.docx | Resultados de la tabla; rechazo con 422 |
| TC-114 | HU-034 / AC-034-01 | Limitar número de adjuntos | Límite | BVA | Borrador con 9 adjuntos | 1. Subir el 10. 2. Subir el 11. | doc10.pdf, doc11.pdf | 10 aceptado; 11 rechazado |
| TC-115 | HU-034 / AC-034-02 | Expirar enlace de descarga | Límite | BVA | Enlace emitido | 1. Usar a 4:59. 2. Usar a 5:01. 3. Acceder a la ruta sin firma. | cotizacion.pdf | Solo 4:59 funciona |
| TC-116 | HU-034 / AC-034-02 | Bloquear archivo sin análisis o infectado | Negativo | Tabla de Decisión | Antimalware detenido y luego activo | 1. Subir y descargar. 2. Reactivar. 3. Subir archivo EICAR. | cotizacion.pdf, eicar de prueba | Pendiente no descargable; se reintenta; EICAR rechazado |
| TC-117 | HU-034 / AC-034-03 | Modificar según estado | Positivo | Tabla de Decisión | Solicitudes en Borrador, Observada y En revisión | 1. Quitar o reemplazar adjunto en cada una. | cotizacion.pdf | Borrador y Observada permiten (Observada conserva versión); En revisión 409 |
| TC-118 | HU-034 / AC-034-03 | Interrumpir carga | Negativo | EP | Borrador | 1. Cortar la red al 50 %. 2. Revisar adjuntos y almacenamiento. | PDF 8 MB | Sin registro ni archivo huérfano |
| TC-119 | HU-034 / AC-034-02 | Heredar los permisos de la solicitud | Negativo | EP | Adjunto no sensible en solicitud de Operaciones; usuario sin alcance sobre ella | 1. Pedir el adjunto por su identificador. | rosa.quispe (Colaborador de Finanzas) | 404 |

### HU-087: Adjuntos sensibles y acceso de aprobadores

```gherkin
# language: es
Característica: Adjuntos sensibles y acceso de aprobadores

  # Cubre CA1, CA2, CA5
  Esquema del escenario: AC-087-01 - Quién ve un adjunto sensible
    Dado un adjunto marcado sensible
    Cuando <persona> lo pide
    Entonces recibe <resultado>

    Ejemplos:
      | persona | resultado |
      | autor | 200 |
      | aprobador asignado sin documentos.sensibles | 200 |
      | administrador con documentos.sensibles | 200 |
      | jefe del área no asignado y sin permiso | 404 |
      | usuario de otra empresa | 404 |

  # Cubre CA3, CA4
  Escenario: AC-087-02 - Marca y acceso posterior
    Dado una solicitud enviada
    Cuando se quita la marca o ya se decidió
    Entonces solo el administrador la quita y el exaprobador lee lo que vio

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-120 | HU-087 / AC-087-01 | Recorrer la tabla de acceso | Negativo | Tabla de Decisión | sustento.pdf sensible en SOL-2026-000020 | 1. Pedirlo con cada persona. 2. Revisar auditoría. | Personas de la tabla | Códigos de la tabla; denegaciones auditadas |
| TC-121 | HU-087 / AC-087-02 | Quitar marca después del envío | Negativo | EP | Solicitud enviada | 1. El autor intenta. 2. admin.a sin motivo y con motivo. | Motivo "Clasificación errónea" | Autor 403; sin motivo 422; con motivo permitido y auditado |
| TC-122 | HU-087 / AC-087-02 | Conservar solo la versión decidida | Negativo | Tabla de Decisión | luis.rojas observó con v1; se subió v2 reasignada a otro | 1. luis.rojas pide v1 y v2. 2. Cambia de área. 3. Se desactiva. | sustento v1 y v2 | Ve v1 y no v2; mantiene tras cambiar de área; pierde al desactivarse |
| TC-123 | HU-087 / AC-087-02 | Restringir quién marca un adjunto sensible | Negativo | Tabla de Decisión | Borrador y solicitud enviada de ana.perez | 1. Marcar como autora. 2. Marcar como admin.a. 3. Intentar como luis.rojas. | sustento.pdf | Autora y admin.a pueden; luis.rojas recibe 403 o 404 |

### HU-018: Borrador y envío de solicitudes

```gherkin
# language: es
Característica: Borrador y envío de solicitudes

  # Cubre CA1, CA2, CA5
  Escenario: AC-018-01 - Borrador y envío
    Dado un Colaborador con un borrador
    Cuando lo envía completo
    Entonces pasa a En revisión conservando su área, y el borrador solo lo ve su autor

  # Cubre CA3, CA4, CA6
  Escenario: AC-018-02 - Código único
    Dado envíos concurrentes o repetidos
    Cuando se asigna el código
    Entonces es único, correlativo y no se reutiliza

  # Cubre CA7, CA8
  Escenario: AC-018-03 - Autoguardado
    Dado un formulario con cambios
    Cuando pasan 60 segundos o vence la sesión
    Entonces se conserva lo autoguardado sin duplicar ni enviar

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-124 | HU-018 / AC-018-01 | Guardar incompleto y proteger borrador | Positivo | Tabla de Decisión | ana.perez | 1. Guardar sin importe. 2. admin.a intenta verlo. | Asunto "Compra de útiles" | Borrador guardado; admin.a recibe 404 |
| TC-125 | HU-018 / AC-018-01 | Validar al enviar | Negativo | Tabla de Decisión | Borrador sin campo o adjunto obligatorio o con adjunto pendiente | 1. Enviar en cada caso. | Importe vacío; sin sustento; archivo en análisis | 422 señalando la causa; sigue en Borrador |
| TC-126 | HU-018 / AC-018-01 | Enviar solicitud completa | Positivo | Flujo E2E | Flujo activo | 1. Completar. 2. Adjuntar. 3. Enviar. 4. Cambiar de área a la persona. | S/ 250.00, sustento.pdf | En revisión; conserva área Operaciones |
| TC-127 | HU-018 / AC-018-02 | Evitar duplicados por doble envío | Negativo | EP | Borrador completo | 1. Enviar dos veces con la misma clave. 2. Repetir con otro contenido. | Idempotency-Key 7f3a-0001 | Un código y una notificación; contenido distinto 422 |
| TC-128 | HU-018 / AC-018-02 | Reiniciar correlativo según zona horaria | Límite | BVA | America/Lima; reloj controlable | 1. Enviar a 31/12/2026 23:59:59 y 01/01/2027 00:00:00 hora de Lima. | Dos borradores | SOL-2026-NNNNNN y SOL-2027-000001 |
| TC-129 | HU-018 / AC-018-02 | Reutilizar prefijo sin colisión | Límite | EP | SOL-2026-000001 emitido | 1. Cambiar a REQ. 2. Enviar. 3. Volver a SOL. 4. Enviar. | Prefijos SOL y REQ | REQ-2026-000002 y SOL-2026-000003 |
| TC-130 | HU-018 / AC-018-03 | Autoguardar sin duplicar | Positivo | EP | Formulario nuevo | 1. Escribir. 2. Esperar 60 s dos veces. 3. Listar. | Asunto "Viáticos" | Un solo borrador actualizado; sin envío |
| TC-131 | HU-018 / AC-018-03 | Recuperar tras sesión vencida | Negativo | Flujo E2E | Autoguardado hecho; dejar sin actividad 30 min | 1. Volver a ingresar. 2. Abrir el borrador. | Asunto "Viáticos" | Se recupera lo último guardado |

### HU-020: Aprobar, rechazar u observar

```gherkin
# language: es
Característica: Aprobar, rechazar u observar

  # Cubre CA1, CA3
  Esquema del escenario: AC-020-01 - Autoridad y transición
    Dado una etapa asignada
    Cuando <actor> decide
    Entonces el resultado es <resultado>

    Ejemplos:
      | actor | resultado |
      | aprobador asignado fuera de su alcance | decisión aceptada |
      | usuario con rol pero no asignado | 403 o 404 |
      | solicitante | 403 |

  # Cubre CA2, CA5
  Escenario: AC-020-02 - Comentarios y registro
    Dado una decisión
    Cuando se registra
    Entonces exige comentario válido para rechazar u observar y queda inmutable

  # Cubre CA4, CA6
  Escenario: AC-020-03 - Concurrencia y fallos
    Dado decisiones simultáneas o un fallo de correo
    Cuando ocurren
    Entonces solo vale la primera y la decisión no se revierte

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-132 | HU-020 / AC-020-01 | Aprobar dos niveles | Positivo | Flujo E2E | Flujo luis.rojas y maria.gomez | 1. Aprobar nivel 1. 2. Aprobar nivel 2. | SOL-2026-000030 | En revisión tras el primero; Aprobada tras el segundo |
| TC-133 | HU-020 / AC-020-01 | Denegar a quien no corresponde | Negativo | Tabla de Decisión | Etapa de luis.rojas | 1. Decidir con cada actor. | ana.perez y jefe de Finanzas | Rechazo sin cambios y auditado |
| TC-134 | HU-020 / AC-020-02 | Validar longitud del comentario | Límite | BVA | Etapa asignada | 1. Rechazar y observar con cada longitud. 2. Aprobar sin comentario. | 9, 10, 2000, 2001 caracteres y 10 espacios | Solo 10 y 2000 aceptados; aprobar sin comentario permitido |
| TC-135 | HU-020 / AC-020-02 | Impedir editar decisiones | Negativo | EP | Decisión registrada | 1. Intentar modificar por API. | PATCH de la decisión | 404 o 405; sin cambios |
| TC-136 | HU-020 / AC-020-03 | Resolver decisiones simultáneas | Negativo | EP | Rol con dos aprobadores | 1. Uno aprueba y otro rechaza a la vez. | SOL-2026-000031 | Una registrada; otra 409 con estado actual |
| TC-137 | HU-020 / AC-020-03 | Mantener decisión si falla el correo | Negativo | EP | Proveedor de correo caído | 1. Aprobar. | SOL-2026-000032 | Aprobada; correo en reintento |

### HU-055: Subsanación

```gherkin
# language: es
Característica: Subsanación

  # Cubre CA1, CA3
  Escenario: AC-055-01 - Corrección
    Dado una solicitud Observada
    Cuando se corrige
    Entonces usa el formulario original, conserva código y registra cambios

  # Cubre CA2, CA4, CA5
  Esquema del escenario: AC-055-02 - Reanudación del flujo
    Dado el reenvío
    Cuando <cambio>
    Entonces vuelve a <etapa>

    Ejemplos:
      | cambio | etapa |
      | solo responde la observación | la etapa que observó |
      | cambia un campo | la primera etapa |
      | cambia un adjunto | la primera etapa |

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-138 | HU-055 / AC-055-01 | Editar con formulario original | Positivo | EP | Observada en etapa 2; el tipo ya tiene v2 | 1. Editar y reenviar. | SOL-2026-000040 | Formulario v1; mismo código; historial muestra cambios |
| TC-139 | HU-055 / AC-055-02 | Recorrer la tabla de reanudación | Positivo | Tabla de Decisión | Observada en etapa 2 | 1. Reenviar en cada variante. | Respuesta; importe 250.00 a 300.00; nuevo adjunto | Etapa según tabla; plazo completo; decisiones previas inválidas si reinicia |
| TC-140 | HU-055 / AC-055-02 | Reevaluar con la versión de flujo original | Positivo | EP | Flujo cambiado después del primer envío | 1. Cambiar importe y reenviar. | Importe 900.00 | Se aplica la versión del primer envío |

### HU-056: Cancelación y anulación

```gherkin
# language: es
Característica: Cancelación y anulación

  # Cubre CA1, CA2, CA3, CA4
  Esquema del escenario: AC-056-01 - Cancelar
    Dado una solicitud en <estado>
    Cuando el solicitante la cancela
    Entonces el resultado es <resultado>

    Ejemplos:
      | estado | resultado |
      | Borrador | Cancelada |
      | Observada | Cancelada con motivo |
      | En revisión | 409 |
      | Aprobada | 409 |

  # Cubre CA5, CA6
  Escenario: AC-056-02 - Anular
    Dado una solicitud En revisión
    Cuando el administrador la anula con motivo
    Entonces queda Cancelada y se notifica

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-141 | HU-056 / AC-056-01 | Cancelar según estado | Negativo | Tabla de Decisión | Una solicitud por estado | 1. Cancelar cada una. 2. Otro usuario intenta. | Motivo "Ya no se requiere" | Según tabla; otro usuario 403 o 404; sin motivo en Observada 422 |
| TC-142 | HU-056 / AC-056-01 | Impedir reabrir cancelada | Negativo | EP | Solicitud Cancelada | 1. Enviar o editar. | SOL-2026-000050 | 409; historial y adjuntos conservados |
| TC-143 | HU-056 / AC-056-02 | Anular con motivo | Positivo | Flujo E2E | En revisión | 1. admin.a anula. | Motivo "Duplicada" | Cancelada, auditada y notificada |
| TC-144 | HU-056 / AC-056-02 | Anular y aprobar a la vez | Negativo | EP | Última etapa | 1. Ejecutar ambas simultáneamente. | SOL-2026-000051 | Una prospera; la otra 409 |

### HU-021: Estado, historial y bandeja

```gherkin
# language: es
Característica: Estado, historial y bandeja

  # Cubre CA1, CA2
  Escenario: AC-021-01 - Línea de tiempo
    Dado una solicitud con eventos
    Cuando se consulta
    Entonces muestra eventos, etapa, pendientes y plazo

  # Cubre CA3, CA4
  Escenario: AC-021-02 - Listado y bandeja
    Dado distintos alcances
    Cuando se listan solicitudes
    Entonces se filtra por alcance y la bandeja incluye lo asignado

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-145 | HU-021 / AC-021-01 | Mostrar historial completo | Positivo | Flujo E2E | Solicitud observada, reenviada, reasignada y aprobada | 1. Abrir detalle. | SOL-2026-000060 | Eventos en orden con fecha y responsable |
| TC-146 | HU-021 / AC-021-01 | Mostrar etapa y plazo | Positivo | EP | Etapa 1 con plazo | 1. Abrir detalle. | Plazo 24 h | Etapa, aprobadores y fecha límite en hora de Lima |
| TC-147 | HU-021 / AC-021-02 | Filtrar respetando alcance | Negativo | EP | 21 solicitudes propias y otras ajenas | 1. Filtrar por estado y fechas. 2. Paginar. | ana.perez, página de 20 | Solo propias; 20 y 1 |
| TC-148 | HU-021 / AC-021-02 | Incluir asignadas fuera de alcance | Positivo | EP | Respaldo Colaborador con etapa asignada | 1. Abrir "Por aprobar". | pedro.salas | La solicitud aparece y se abre |

### HU-022: Plazos y alertas

```gherkin
# language: es
Característica: Plazos y alertas

  # Cubre CA1, CA5
  Escenario: AC-022-01 - Configuración del plazo
    Dado una etapa
    Cuando se define su plazo
    Entonces admite 1 a 720 horas o ninguno

  # Cubre CA2, CA3, CA4, CA6
  Escenario: AC-022-02 - Vencimiento
    Dado una etapa con plazo
    Cuando se supera
    Entonces se marca Vencida, avisa una vez y sigue decidible

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-149 | HU-022 / AC-022-01 | Validar rango de plazo | Límite | BVA | admin.a | 1. Guardar cada valor. | 0, 1, 720, 721, vacío | 1, 720 y vacío aceptados |
| TC-150 | HU-022 / AC-022-01 | No vencer sin plazo | Negativo | EP | Etapa sin plazo; reloj +90 días | 1. Consultar. | SOL-2026-000070 | No figura vencida |
| TC-151 | HU-022 / AC-022-02 | Marcar en el instante correcto | Límite | BVA | Plazo 1 h desde 10:00:00 | 1. Consultar a 11:00:00 y 11:00:01. | Reloj controlado | En plazo y luego Vencida |
| TC-152 | HU-022 / AC-022-02 | Avisar una vez y permitir decidir | Positivo | Tabla de Decisión | Etapa vencida | 1. Ejecutar el verificador dos veces. 2. Aprobar. | SOL-2026-000071 | Un aviso por destinatario; no se decide sola; aprobación aceptada |

### HU-058: Reasignación

```gherkin
# language: es
Característica: Reasignación

  # Cubre CA1, CA2, CA3, CA5
  Escenario: AC-058-01 - Reasignar
    Dado una etapa pendiente
    Cuando el administrador la reasigna con motivo
    Entonces cambia el aprobador sin decidir ni reiniciar el plazo

  # Cubre CA4, CA6
  Escenario: AC-058-02 - Pendientes sin aprobador
    Dado etapas huérfanas o un usuario a desactivar
    Cuando el administrador revisa
    Entonces las ve listadas

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-153 | HU-058 / AC-058-01 | Reasignar correctamente | Positivo | Flujo E2E | Plazo 24 h con 10 h | 1. Reasignar a maria.gomez. | Motivo "Vacaciones" | Historial y auditoría; quedan 14 h; notificación |
| TC-154 | HU-058 / AC-058-01 | Rechazar aprobador no elegible o sin motivo | Negativo | Tabla de Decisión | Etapa pendiente | 1. Reasignar a cada uno. | Solicitante, inactivo, Auditor puro; sin motivo | 422 |
| TC-155 | HU-058 / AC-058-02 | Listar huérfanas y pendientes | Positivo | EP | Una etapa sin aprobador y 2 pendientes de luis.rojas | 1. Abrir bandeja. 2. Iniciar desactivación. | luis.rojas | Se listan las 1 y 2 respectivamente |

### HU-040: Centro de notificaciones

```gherkin
# language: es
Característica: Centro de notificaciones

  # Cubre CA1, CA2, CA4, CA5
  Escenario: AC-040-01 - Contador y lectura
    Dado notificaciones nuevas
    Cuando llegan o se leen
    Entonces el contador se actualiza sin extender la sesión

  # Cubre CA3
  Escenario: AC-040-02 - Permisos al abrir
    Dado una notificación antigua
    Cuando se perdió el acceso
    Entonces no se revelan datos

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-156 | HU-040 / AC-040-01 | Limitar visual del contador | Límite | BVA | Generar notificaciones | 1. Ver con 99 y 100. 2. Marcar una y todas. | 99 y 100 no leídas | "99" y "99+"; luego disminuye y llega a 0 |
| TC-157 | HU-040 / AC-040-01 | Aparecer en 60 segundos sin extender sesión | Límite | BVA | Pestaña abierta sin acciones | 1. Generar evento. 2. Medir. 3. Esperar 30 min. | 1 solicitud por aprobar | Visible en ≤ 60 s; sesión expira a los 30 min |
| TC-158 | HU-040 / AC-040-02 | Revalidar permisos | Negativo | EP | Notificación y luego pérdida de acceso | 1. Abrirla. | SOL-2026-000080 | Mensaje sin datos del registro |

### HU-041: Notificaciones por correo

```gherkin
# language: es
Característica: Notificaciones por correo

  # Cubre CA1, CA2, CA3, CA4
  Escenario: AC-041-01 - Correos por evento
    Dado un evento R1
    Cuando se notifica
    Entonces se envía una vez, a activos, con contenido mínimo

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-159 | HU-041 / AC-041-01 | Enviar cada evento R1 | Positivo | Tabla de Decisión | Buzón simulado | 1. Provocar cada evento de la sección 5. | Por aprobar, aprobada, rechazada, observada, vencida, sin aprobador, reasignada, anulada | Destinatario correcto y un correo por evento |
| TC-160 | HU-041 / AC-041-01 | Excluir datos sensibles | Negativo | EP | Solicitud con importe, comentario y adjunto | 1. Rechazar. 2. Revisar correo. | S/ 12500.00, comentario "Revisar proveedor" | Solo código, tipo, estado y enlace |
| TC-161 | HU-041 / AC-041-01 | No enviar a inactivos | Negativo | EP | Solicitante desactivado | 1. Aprobar su solicitud. | ana.perez inactiva | Sin correo |

### HU-014: Dashboard

```gherkin
# language: es
Característica: Dashboard

  # Cubre CA1, CA3, CA4
  Escenario: AC-014-01 - Tarjetas
    Dado solicitudes en varios estados
    Cuando se abre el dashboard
    Entonces las cifras coinciden con el listado del alcance

  # Cubre CA2
  Escenario: AC-014-02 - Por aprobar
    Dado etapas asignadas
    Cuando abre el dashboard
    Entonces ve "Por aprobar"

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-162 | HU-014 / AC-014-01 | Contar por estado | Positivo | Tabla de Decisión | 2 En revisión (1 vencida), 1 Observada, 3 Aprobadas, 1 Rechazada | 1. Abrir. 2. Entrar a cada listado. | luis.rojas, área Operaciones | Pendientes 2, Vencidas 1, Observadas 1, Aprobadas 3, Rechazadas 1; coinciden |
| TC-163 | HU-014 / AC-014-01 | Mostrar vacío y respetar alcance | Negativo | EP | Usuario sin solicitudes; datos de otras áreas | 1. Abrir dashboard. | rosa.quispe nueva | Ceros y mensaje de vacío |
| TC-164 | HU-014 / AC-014-02 | Mostrar tarjeta a asignado sin rol | Positivo | EP | pedro.salas con 1 etapa | 1. Abrir. | pedro.salas | "Por aprobar: 1" |

### HU-042: Listado y exportación

```gherkin
# language: es
Característica: Listado y exportación

  # Cubre CA1, CA2, CA4
  Escenario: AC-042-01 - Filtrar y exportar
    Dado solicitudes filtrables
    Cuando se exporta
    Entonces el archivo contiene exactamente lo filtrado y autorizado

  # Cubre CA3
  Escenario: AC-042-02 - Seguridad de la exportación
    Dado una exportación
    Cuando se genera
    Entonces exige permiso, neutraliza fórmulas y se audita

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-165 | HU-042 / AC-042-01 | Exportar con filtros | Positivo | Flujo E2E | Datos de varias áreas | 1. Filtrar. 2. Exportar XLSX y CSV. | Diciembre 2026, Operaciones, Aprobada, aprobador luis.rojas | Mismas filas que pantalla; UTF-8 con tildes |
| TC-166 | HU-042 / AC-042-01 | Exportar sin resultados | Límite | BVA | Filtro sin coincidencias | 1. Exportar CSV. | Periodo enero 2020 | Solo encabezados |
| TC-167 | HU-042 / AC-042-01 | Limitar volumen | Límite | BVA | 50000 y 50001 filas | 1. Exportar. | Dos conjuntos | 50000 generado; 50001 rechazado con aviso |
| TC-168 | HU-042 / AC-042-02 | Neutralizar fórmulas | Negativo | EP | Solicitud con texto malicioso | 1. Exportar y abrir. | =HYPERLINK("http://evil.test"), +1, @SUM(A1), importe -25.50 | Textos neutralizados; -25.50 numérico |
| TC-169 | HU-042 / AC-042-02 | Denegar sin permiso y auditar | Negativo | Tabla de Decisión | ana.perez y analista | 1. Exportar con cada uno. | GET de exportación | ana.perez 403; exportación del analista auditada |

### TRANSV: Reglas transversales (sección 2)

```gherkin
# language: es
Característica: Reglas transversales (sección 2)

  # Cubre reglas 2.x
  Escenario: AC-TRANSV-01 - Comportamiento común
    Dado cualquier módulo del MVP
    Cuando se aplican las reglas comunes
    Entonces se cumplen de forma uniforme

```

| ID | Trazabilidad | Título | Tipo | Técnica | Precondiciones | Pasos | Datos de Entrada | Resultado Esperado |
|---|---|---|---|---|---|---|---|---|
| TC-170 | TRANSV / AC-TRANSV-01 | Detectar edición concurrente | Negativo | EP | Dos sesiones editan el mismo borrador | 1. Guardar en una. 2. Guardar en la otra. | version 1 | Segunda recibe 409 |
| TC-171 | TRANSV / AC-TRANSV-01 | Resistir inyección y XSS | Negativo | EP | Campos de texto y búsqueda | 1. Ingresar cargas y visualizar. | ' OR 1=1 -- y <script>alert(1)</script> | Sin ejecución ni datos extra; texto escapado |
| TC-172 | TRANSV / AC-TRANSV-01 | Admitir Unicode y recortar espacios | Positivo | EP | Formulario de usuario | 1. Guardar. | "  Iñaki O'Connor 😊  " | Guardado sin espacios extremos, caracteres intactos |
| TC-173 | TRANSV / AC-TRANSV-01 | Limitar peticiones por usuario | Límite | BVA | Sesión activa | 1. Enviar 101 peticiones en 60 s. | GET listado | La 101 devuelve 429 |
| TC-174 | TRANSV / AC-TRANSV-01 | Cumplir accesibilidad y navegadores | Positivo | EP | Flujo crear y aprobar | 1. Auditar WCAG. 2. Ejecutar en 4 navegadores. | Chrome, Edge, Firefox, Safari | Sin fallos AA críticos; flujo completo |
