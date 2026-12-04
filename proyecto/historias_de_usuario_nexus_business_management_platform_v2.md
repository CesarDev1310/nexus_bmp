# Catálogo de Historias de Usuario — NEXUS Business Management Platform

**Versión:** 2.0
**Fecha:** 03 de diciembre de 2026
**Documentos base:** `Lista_requerimientos_nexus_business_management.md` (v1.0) e `historias_de_usuario_nexus_business_management_platform.md` (v1.0)
**Objetivo:** servir como especificación de construcción del sistema completo, historia por historia.

---

## 0. Cómo usar este documento

1. Construir por **fase** (R0 a R4) y, dentro de cada fase, respetando **Depende de**. Ninguna historia depende de una fase posterior.
2. Las secciones 1 a 6 son **obligatorias para todas las historias**: decisiones, reglas transversales, permisos, estados, notificaciones y datos.
3. Una historia está terminada cuando cumple sus criterios de aceptación (CA) y la Definition of Done (2.1).
4. Las decisiones marcadas `[SUPUESTO]` se tomaron para poder avanzar. Deben validarse con el Product Owner; las que afectan lo legal o comercial, antes de producción.

### 0.1 Cambios frente a la versión 1.0

- Cada historia tiene **una sola fase y una sola prioridad**. Las historias mixtas se dividieron.
- Se conservan los identificadores HU-001 a HU-051. Se agregan HU-052 a HU-078.
- Entran al MVP: subsanación, plazos de aprobación, jerarquía de aprobadores, reasignación, configuración de módulos y auditoría de accesos denegados.
- Se agregan autenticación completa, operación (respaldos, monitoreo, rendimiento), centros de costo, aprobación de gastos y derechos de datos personales.
- La **prioridad de la historia** indica su fase de construcción y puede diferir de la prioridad del RF de origen.

---

## 1. Decisiones de producto y arquitectura

| ID | Decisión `[SUPUESTO]` |
|---|---|
| D-01 | Solo el Superadministrador registra empresas. No hay autorregistro. El criterio 1 del MVP se cumple así: el Superadministrador registra y el Administrador empresarial configura su espacio. |
| D-02 | La subsanación de solicitudes observadas entra al MVP. |
| D-03 | Los plazos de aprobación entran al MVP en horas calendario (RF-004.02 es P0 y exige "vencidas"). Los días hábiles y feriados llegan en R2. |
| D-04 | Nadie puede decidir sobre una solicitud propia. La etapa escala según HU-013. |
| D-05 | Si una etapa tiene varios aprobadores posibles, basta la primera decisión válida. |
| D-06 | Cada usuario empresarial pertenece a una sola empresa. El correo es único en toda la plataforma, sin distinguir mayúsculas. El Superadministrador es una identidad aparte. |
| D-07 | Sesión: token de acceso de 15 min, token de refresco rotativo, cierre por 30 min de inactividad y duración máxima de 12 h. |
| D-08 | Bloqueo de 15 min tras 5 intentos fallidos. Contraseña de 12 a 128 caracteres, rechazando las comprometidas conocidas. MFA TOTP obligatorio para Superadministrador y Administrador empresarial; opcional para el resto. |
| D-09 | Recurso de otra empresa o fuera del alcance de visibilidad: **404**. Recurso visible o módulo sin permiso para la acción: **403**. Sin sesión válida: **401**. Ambos 403 y 404 por control de acceso se auditan. |
| D-10 | Tipos de solicitud, formularios y flujos se versionan. Lo ya enviado conserva la versión con la que se envió. |
| D-11 | Adjuntos: PDF, JPG, PNG, DOCX y XLSX; máximo 10 MB por archivo y 10 archivos por registro. Se valida el contenido real y se analiza antimalware. |
| D-12 | Permisos efectivos: unión de roles por módulo y operación; prevalece el alcance más amplio de cada combinación. No hay permisos negativos. |
| D-13 | Multiempresa: base de datos y esquema compartidos, columna `empresa_id` y Row Level Security de PostgreSQL. |
| D-14 | Tecnología: Angular + Tailwind CSS, NestJS (monolito modular), PostgreSQL, almacenamiento compatible con S3, identidad propia con Argon2id (federación OIDC posterior), API REST `/api/v1`. |
| D-15 | Importes en decimal exacto (18,2), redondeo mitad hacia arriba. Cada empresa tiene moneda base; una operación en otra moneda guarda el tipo de cambio ingresado. Los impuestos son una tasa informativa por línea; no hay gestión tributaria. |
| D-16 | Fechas almacenadas en UTC y mostradas en la zona horaria de la empresa. |
| D-17 | Capacidad inicial: 100 empresas, 200 usuarios por empresa, 500 usuarios concurrentes. Rendimiento: p95 ≤ 3 s. Disponibilidad mensual: 99.5 %. RPO: 1 h. RTO: 4 h. |
| D-18 | Idioma de lanzamiento: español (es-PE), con textos preparados para traducción. |
| D-19 | Retención de datos de negocio y auditoría: 5 años. Una solicitud de supresión anonimiza los datos personales y conserva la auditoría con un identificador seudónimo. Requiere validación legal (Ley N.º 29733). |
| D-20 | Empresa **Suspendida**: bloqueo temporal y reversible; los plazos se pausan. **Desactivada**: fin de contrato; datos conservados según D-19. |

---

## 2. Reglas transversales

### 2.1 Definition of Done

- **Aislamiento:** toda consulta, archivo, reporte, notificación, exportación y proceso asíncrono se limita por `empresa_id` tomado de la sesión, nunca del cliente (RNF-004, RN-001, RN-002).
- **Autorización:** se valida en el backend en cada operación, con mínimo privilegio y las respuestas de D-09 (RNF-003, RNF-008).
- **Seguridad:** HTTPS/TLS; protección contra inyección, XSS y CSRF; secretos fuera del código; datos sensibles cifrados en reposo (RNF-001, RNF-005, RNF-006).
- **Integridad:** operaciones críticas en transacción. Las entidades transaccionales guardan `id`, `empresa_id`, `estado`, `creado_por`, `fecha_creacion`, `modificado_por`, `fecha_modificacion` y `version` (RNF-019).
- **Auditoría:** las operaciones de creación, modificación, eliminación, aprobación y cambio de permisos generan evento (HU-046).
- **Interfaz:** responsive desde 360 px; WCAG 2.2 AA; Chrome, Edge, Firefox y Safari en sus dos últimas versiones (RNF-012, RNF-013, RNF-014, RNF-015).
- **Pruebas:** unitarias, de integración y E2E de los flujos críticos en CI; prueba de aislamiento entre dos empresas por cada endpoint nuevo (RNF-024).
- **API:** contrato OpenAPI actualizado y versionado (RNF-020).

### 2.2 Comportamiento común

| Tema | Regla |
|---|---|
| Listados | Búsqueda, filtros, ordenamiento y paginación de 20 (máximo 100). Orden por defecto: más reciente primero. |
| Formularios | Campos obligatorios marcados; error junto al campo; los datos ingresados no se pierden ante un error. |
| Texto | Se recortan espacios en los extremos. Se admite Unicode. Un campo obligatorio con solo espacios es vacío. Máximos: 150 caracteres en nombres y 2000 en comentarios. |
| Concurrencia | Edición con control optimista por `version`; un conflicto devuelve **409** y pide recargar. |
| Reintentos | Creación y envío aceptan `Idempotency-Key`; repetir la petición no duplica. |
| Confirmación | Enviar, decidir, cancelar, desactivar, revocar y eliminar piden confirmación. |
| Eliminación | Los registros con historial no se borran: se desactivan o anulan. |
| Exportación | Las celdas que empiezan con `=`, `+`, `-` o `@` se neutralizan en CSV y XLSX. Los números negativos se exportan como número. |
| Abuso | Límite inicial: 100 peticiones por minuto por usuario y 10 por minuto por IP en autenticación; el exceso devuelve **429**. |

---

## 3. Roles y matriz de permisos inicial

Roles predefinidos y editables por empresa. El Superadministrador opera sobre la plataforma y **no accede a los datos operativos** de las empresas.

Operaciones: **C** consultar, **R** registrar, **E** editar, **A** aprobar, **D** desactivar o eliminar. Alcance: **(P)** propios, **(Ar)** de su área y subáreas, **(Em)** toda la empresa.

| Rol | Configuración | Solicitudes | Compras | Inventario y activos | Gastos y presupuesto | Documentos | Tareas | Reportes | Auditoría |
|---|---|---|---|---|---|---|---|---|---|
| Administrador empresarial | CRED (Em) | CRED (Em) | C (Em) | C (Em) | C (Em) | CRED (Em) | CRED (Em) | C (Em) | C (Em) |
| Gerente general | — | CRA (Em) | CA (Em) | C (Em) | CA (Em) | C (Em) | CRE (Em) | C (Em) | — |
| Jefe de área | — | CREA (Ar) | CRA (Ar) | C (Ar) | CA (Ar) | CR (Ar) | CRED (Ar) | C (Ar) | — |
| Analista administrativo | — | CRE (Em) | CR (Em) | C (Em) | CRE (Em) | CRE (Em) | CRE (Em) | C (Em) | — |
| Colaborador | — | CRE (P) | CR (P) | — | CRE (P) | CR (P) | CE (P) | — | — |
| Responsable de compras | — | C (Em) | CRED (Em) | C (Em) | — | CR (Em) | CRE (P) | C (Em) | — |
| Responsable de almacén | — | CR (P) | C (Em) | CRED (Em) | — | CR (P) | CRE (P) | C (Em) | — |
| Responsable financiero | — | CA (Em) | C (Em) | — | CREDA (Em) | CR (Em) | CRE (P) | C (Em) | — |
| Auditor | — | C (Em) | C (Em) | C (Em) | C (Em) | C (Em) | C (Em) | C (Em) | C (Em) |

El permiso de exportar acompaña inicialmente a la consulta, salvo para el rol Colaborador. Todo usuario puede consultar y editar su perfil, sus notificaciones y sus preferencias. Ver un documento marcado como sensible requiere además el permiso `documentos.sensibles`.

---

## 4. Estados y transiciones

Toda transición no listada se rechaza con **409**.

### 4.1 Solicitud

| Desde | Acción | Quién | Hacia |
|---|---|---|---|
| — | Guardar | Solicitante | Borrador |
| Borrador | Enviar | Solicitante | En revisión |
| En revisión | Aprobar (quedan etapas) | Aprobador de la etapa | En revisión |
| En revisión | Aprobar (última etapa) | Aprobador de la etapa | Aprobada |
| En revisión | Rechazar | Aprobador de la etapa | Rechazada |
| En revisión | Observar | Aprobador de la etapa | Observada |
| Observada | Reenviar | Solicitante | En revisión (etapa que observó) |
| Borrador, Observada | Cancelar | Solicitante | Cancelada |
| Aprobada, Rechazada | Cerrar (R2) | Analista | Cerrada |

- "Enviada" es un evento del historial, no un estado.
- Si al reenviar cambió el importe principal, el flujo reinicia desde la primera etapa (HU-055).
- "Vencida" es una **marca**, no un estado: solicitud En revisión cuya etapa superó el plazo.
- Aprobada, Rechazada, Cancelada y Cerrada no se editan, salvo lo previsto en HU-057.

### 4.2 Otras entidades

| Entidad | Estados y transiciones |
|---|---|
| Empresa | Activa ↔ Suspendida; Activa o Suspendida → Desactivada; Desactivada → Activa (con motivo) |
| Usuario | Invitado → Activo → Inactivo → Activo; Activo → Bloqueado temporal → Activo |
| Orden de compra | Borrador → Emitida → Recibida parcial → Recibida completa; Borrador o Emitida sin recepciones → Anulada |
| Gasto | Borrador → En revisión → Aprobado, Rechazado u Observado; Observado → En revisión; Aprobado → Anulado |
| Tarea | Pendiente → En progreso → Completada; Pendiente o En progreso → Cancelada; Completada → En progreso |
| Activo | Disponible ↔ Asignado; Disponible o Asignado ↔ En mantenimiento; Disponible → Dado de baja |
| Suscripción | Activa → Por vencer (30 días antes) → Vencida; Activa o Por vencer → Suspendida o Cancelada |

---

## 5. Matriz de notificaciones

| Evento | Destinatario | Interna | Correo | Fase |
|---|---|---|---|---|
| Invitación y recuperación de contraseña | Usuario | No | Obligatorio | R1 |
| Solicitud por aprobar | Aprobadores de la etapa | Sí | Sí | R1 |
| Solicitud aprobada, rechazada u observada | Solicitante | Sí | Sí | R1 |
| Etapa vencida | Aprobadores y superior | Sí | Sí | R1 |
| Etapa sin aprobador válido | Administrador empresarial | Sí | Sí | R1 |
| Tarea asignada o por vencer | Responsable | Sí | Según preferencia | R3 |
| Desviación presupuestaria | Responsable financiero y jefe de área | Sí | Según preferencia | R3 |
| Stock mínimo | Responsable de almacén | Sí | Según preferencia | R3 |
| Documento por vencer | Responsables configurados | Sí | Según preferencia | R3 |

El correo solo incluye código, tipo, estado y enlace. Nunca importes, comentarios, datos personales ni adjuntos (RN-009).

---

## 6. Modelo de datos mínimo

| Dominio | Entidades |
|---|---|
| Plataforma | Empresa, ModuloEmpresa, ParametroEmpresa, Plan, Suscripcion |
| Identidad | Usuario, Rol, Permiso, UsuarioRol, Invitacion, Sesion, FactorMFA, TokenRecuperacion |
| Organización | Area (incluye departamentos como nivel jerárquico), Cargo, CentroCosto, CalendarioLaboral |
| Solicitudes | TipoSolicitud, VersionFormulario, Solicitud, FlujoAprobacion, VersionFlujo, EtapaFlujo, ReglaEnrutamiento, EtapaSolicitud, Aprobacion, Comentario, Delegacion |
| Compras | Proveedor, LineaSolicitudCompra, Cotizacion, OrdenCompra, LineaOrdenCompra, Recepcion |
| Inventario | Almacen, Ubicacion, Producto, MovimientoInventario, Existencia, Activo, AsignacionActivo, Mantenimiento |
| Finanzas | CategoriaGasto, Gasto, Rendicion, Presupuesto, UmbralPresupuesto |
| Transversal | Documento, VersionDocumento, Tarea, Notificacion, PreferenciaNotificacion, EnvioCorreo, ReglaAutomatizacion, EjecucionAutomatizacion, Integracion, Credencial, LogIntegracion, RegistroAuditoria, InteraccionIA |

---

## 7. Historias de usuario

## R0 — Fundamentos

### HU-077: Base técnica, integración continua y pruebas
**Fase:** R0 | **Prioridad:** P0 | **Depende de:** — | **Traza:** RNF-016, RNF-020, RNF-024, RNF-001, RNF-006
**Como** equipo de desarrollo, **quiero** una base modular con integración continua, **para** construir sin degradar calidad ni seguridad.
- CA1: el monolito separa módulos de negocio y capas de dominio, aplicación e infraestructura; un módulo no accede a las tablas internas de otro.
- CA2: cada cambio ejecuta lint, compilación, pruebas y análisis de secretos y dependencias; una falla impide integrar.
- CA3: existen entornos separados de desarrollo, pruebas y producción, con migraciones de base de datos versionadas.
- CA4: la API se publica bajo `/api/v1` con OpenAPI generado y errores con formato único (código, mensaje, campo, id de correlación).
- CA5: los secretos se leen de un gestor de secretos; todo tráfico usa TLS.

### HU-005: Aislamiento de datos multiempresa
**Fase:** R0 | **Prioridad:** P0 | **Depende de:** HU-077 | **Traza:** RF-001.03, RNF-004, RN-001, RN-002
**Como** Superadministrador SaaS, **quiero** que cada empresa solo acceda a sus datos, **para** evitar fugas de información entre clientes.
- CA1: todas las tablas operativas tienen `empresa_id` obligatorio y Row Level Security activa.
- CA2: la aplicación se conecta con un rol de base de datos que no puede omitir esas políticas.
- CA3: sin contexto de empresa, una consulta no devuelve filas.
- CA4: archivos, cachés, colas y exportaciones separan sus claves por empresa.
- CA5: `Dado` un usuario de la empresa A, `cuando` pide por API un identificador de la empresa B, `entonces` recibe 404, no se revela ningún dato y queda un evento de auditoría.
- CA6: un `empresa_id` enviado en el cuerpo o la URL se ignora o rechaza.

### HU-046: Registro de auditoría y accesos denegados
**Fase:** R0 | **Prioridad:** P0 | **Depende de:** HU-005 | **Traza:** RF-015.01, RF-015.02, RF-015.04, RF-015.06
**Como** Auditor, **quiero** un registro inalterable de las operaciones relevantes, **para** reconstruir quién hizo qué y cuándo.
- CA1: eventos mínimos: inicio y cierre de sesión, fallo de autenticación, alta, cambio y baja de registros, decisiones, cambios de estado, permisos y configuración, descarga de documentos, exportaciones y accesos denegados.
- CA2: cada evento guarda `empresa_id`, usuario, fecha UTC, acción, entidad, id, resultado, IP e id de correlación.
- CA3: la auditoría es de solo inserción; ni la aplicación ni un usuario de negocio pueden editar o borrar.
- CA4: nunca se registran contraseñas, tokens ni contenido de archivos.
- CA5: si no puede registrarse el evento de una operación crítica, la operación se revierte.

## R1 — MVP

### HU-075: Monitoreo y observabilidad
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-077 | **Traza:** RNF-009, RNF-017
**Como** equipo de operación, **quiero** logs, métricas y alertas centralizados, **para** detectar y diagnosticar fallos antes que los usuarios.
- CA1: logs estructurados con id de correlación, sin datos sensibles.
- CA2: métricas de disponibilidad, latencia p95, tasa de errores y colas pendientes.
- CA3: alerta ante 5xx mayor a 2 % o p95 mayor a 3 s durante 5 min.
- CA4: existe un endpoint de salud que verifica base de datos y almacenamiento.

### HU-074: Respaldos y recuperación
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-077 | **Traza:** RNF-018, RNF-023
**Como** Superadministrador SaaS, **quiero** respaldos probados, **para** recuperar el servicio sin pérdidas inaceptables.
- CA1: recuperación a un punto en el tiempo de la base de datos con RPO de 1 h; versionado del almacenamiento de archivos.
- CA2: respaldos cifrados, en ubicación separada, con retención de 30 días.
- CA3: restauración de prueba documentada antes del lanzamiento y cada trimestre, cumpliendo RTO de 4 h.
- CA4: un respaldo fallido genera alerta.

### HU-076: Rendimiento y capacidad
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-075 | **Traza:** RNF-010, RNF-011
**Como** usuario, **quiero** respuestas rápidas con la carga esperada, **para** trabajar sin interrupciones.
- CA1: con la carga de D-17, el p95 de listados, detalle, envío y decisión es ≤ 3 s.
- CA2: la aplicación no guarda estado en memoria que impida escalar horizontalmente.
- CA3: exportaciones de más de 5000 filas, correos y análisis de archivos se procesan en segundo plano.

### HU-001: Inicio y cierre de sesión
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-005, HU-046 | **Traza:** RNF-002, RNF-007
**Como** usuario, **quiero** iniciar y cerrar sesión de forma segura, **para** acceder solo a lo que me corresponde.
- CA1: se valida correo y contraseña contra hash Argon2id.
- CA2: ante credenciales inválidas o correo inexistente se muestra el mismo mensaje.
- CA3: se aplican las reglas de sesión y bloqueo de D-07 y D-08.
- CA4: un usuario Inactivo o de una empresa no Activa no accede; el motivo solo se informa tras validar la contraseña.
- CA5: cerrar sesión revoca el token de refresco; reutilizar un token de refresco ya rotado revoca la sesión completa.
- CA6: las cookies son `HttpOnly`, `Secure` y `SameSite`.

### HU-052: Recuperación y cambio de contraseña
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-001 | **Traza:** RNF-002, RNF-007
**Como** usuario, **quiero** recuperar o cambiar mi contraseña, **para** no perder el acceso.
- CA1: el enlace de recuperación es de un solo uso, dura 30 min e invalida los anteriores.
- CA2: la respuesta no revela si el correo existe.
- CA3: el cambio exige la contraseña actual y cumple D-08.
- CA4: tras cambiar o restablecer, se revocan las demás sesiones y se avisa por correo.

### HU-053: Segundo factor de autenticación
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-001 | **Traza:** RNF-007
**Como** administrador, **quiero** un segundo factor, **para** proteger las cuentas con más privilegios.
- CA1: MFA TOTP obligatorio en el primer acceso para los roles de D-08.
- CA2: se entregan códigos de recuperación de un solo uso, almacenados con hash.
- CA3: un código TOTP no se acepta dos veces; los intentos fallidos cuentan para el bloqueo.
- CA4: restablecer el MFA de un usuario requiere un administrador y queda auditado.

### HU-003: Registro y mantenimiento de empresas
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-001, HU-053 | **Traza:** RF-001.01, RNF-021
**Como** Superadministrador SaaS, **quiero** registrar y editar empresas, **para** habilitar nuevos espacios de trabajo.
- CA1: obligatorios: razón social, nombre comercial, identificador tributario, país, dirección, moneda y zona horaria.
- CA2: el identificador tributario es único por país; para Perú se valida el formato de RUC de 11 dígitos.
- CA3: moneda ISO 4217, país ISO 3166 y zona horaria IANA.
- CA4: al crear la empresa quedan los roles de la sección 3 y todos los módulos del MVP habilitados.
- CA5: la moneda base no puede cambiarse si ya existen operaciones con importes.

### HU-054: Alta del primer Administrador empresarial
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-003 | **Traza:** RF-001.01, RF-002.02
**Como** Superadministrador SaaS, **quiero** invitar al primer administrador de una empresa, **para** que configure su espacio.
- CA1: la invitación dura 72 h, es de un solo uso y puede reenviarse invalidando la anterior.
- CA2: al aceptar, define contraseña y MFA.
- CA3: una empresa siempre conserva al menos un Administrador empresarial activo.

### HU-004: Activar, suspender y desactivar empresas
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-003 | **Traza:** RF-001.02, RNF-022
**Como** Superadministrador SaaS, **quiero** cambiar el estado de una empresa, **para** controlar el acceso al servicio.
- CA1: las transiciones siguen 4.2, piden confirmación y motivo, y se auditan.
- CA2: al suspender o desactivar se revocan las sesiones; las peticiones siguientes devuelven 401.
- CA3: durante la suspensión se pausan plazos, automatizaciones y correos operativos; al reactivar, el plazo continúa con el tiempo restante.
- CA4: no se elimina ningún dato.

### HU-006: Módulos y parámetros por empresa
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-003 | **Traza:** RF-001.04, RF-001.05
**Como** Superadministrador SaaS o Administrador empresarial, **quiero** configurar módulos y parámetros, **para** adaptar la plataforma a cada empresa.
- CA1: solo el Superadministrador habilita o deshabilita módulos.
- CA2: parámetros editables por la empresa: logo (PNG o JPG de hasta 1 MB), prefijos de códigos, formato de fecha, zona horaria y aprobador de respaldo.
- CA3: antes de deshabilitar un módulo se muestra cuántos procesos abiertos tiene.
- CA4: un módulo deshabilitado desaparece del menú y sus endpoints devuelven 403; sus datos se conservan.

### HU-012: Áreas, cargos y jerarquías
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-054 | **Traza:** RF-003.01, RF-003.02, RF-003.03
**Como** Administrador empresarial, **quiero** modelar el organigrama, **para** determinar responsables y alcances.
- CA1: las áreas forman un árbol de hasta 6 niveles sin ciclos; los departamentos son un nivel de ese árbol.
- CA2: cada área admite un jefe titular que sea usuario activo.
- CA3: nombre de área único dentro de la misma área padre; los cargos admiten un cargo superior sin ciclos.
- CA4: un área con usuarios, subáreas activas o procesos abiertos no puede desactivarse.

### HU-009: Roles y permisos
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-012 | **Traza:** RF-002.03, RF-002.04, RF-002.06, RNF-003, RNF-008
**Como** Administrador empresarial, **quiero** definir roles y asignarlos, **para** aplicar mínimo privilegio.
- CA1: cada permiso combina módulo, operación (consultar, crear, editar, aprobar, eliminar, exportar) y alcance (propios, área, empresa).
- CA2: los roles predefinidos siguen la sección 3; un usuario puede tener varios y se combinan según D-12.
- CA3: "área" incluye sus subáreas.
- CA4: un cambio de permisos aplica desde la petición siguiente.
- CA5: nadie puede otorgarse permisos que no tiene ni modificar sus propios roles.
- CA6: un rol con usuarios asignados no puede eliminarse.

### HU-008: Gestión e invitación de usuarios
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-009 | **Traza:** RF-002.01, RF-002.02, RF-002.05
**Como** Administrador empresarial, **quiero** gestionar los usuarios de mi empresa, **para** controlar quién accede.
- CA1: datos: nombres, apellidos, correo, área, cargo y roles.
- CA2: correo único según D-06; si ya existe, no se revela en qué empresa.
- CA3: la invitación sigue las reglas de HU-054 CA1.
- CA4: desactivar revoca sesiones de inmediato y conserva el historial.
- CA5: antes de desactivar se listan sus aprobaciones pendientes y jefaturas para reasignarlas (HU-058).
- CA6: no se puede desactivar al último administrador activo.

### HU-010: Revocación de sesiones y bloqueo
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-008 | **Traza:** RF-002.07, RNF-007
**Como** Administrador empresarial, **quiero** revocar sesiones y bloquear accesos, **para** responder ante incidentes o bajas.
- CA1: "Revocar sesiones" cierra las sesiones y permite volver a iniciar.
- CA2: "Bloquear" cierra las sesiones e impide iniciar hasta desbloquear.
- CA3: el efecto es inmediato, también sobre tokens de acceso no vencidos.
- CA4: la siguiente petición devuelve 401 y lleva al inicio de sesión.
- CA5: ambas acciones piden confirmación y se auditan.

### HU-002: Navegación según módulos y permisos
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-006, HU-009 | **Traza:** RNF-003, RNF-012, RNF-015
**Como** usuario, **quiero** un menú adaptado a mis permisos, **para** navegar sin opciones que no puedo usar.
- CA1: la interfaz incluye menú, encabezado, perfil y acceso a notificaciones.
- CA2: solo se muestran módulos habilitados y permitidos.
- CA3: el acceso directo por URL o API sin permiso responde según D-09.
- CA4: en pantallas de 360 px pueden consultarse registros y atender aprobaciones.

### HU-017: Tipos de solicitud y formularios
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-009 | **Traza:** RF-005.02
**Como** Administrador empresarial, **quiero** definir tipos de solicitud, **para** estandarizar las peticiones.
- CA1: campos: texto, texto largo, número, importe, fecha, lista y casilla; con orden, ayuda, obligatoriedad, mínimo y máximo.
- CA2: se configuran los adjuntos requeridos y su obligatoriedad.
- CA3: máximo 50 campos; un tipo admite como máximo un campo de importe principal, usado para enrutar.
- CA4: editar un tipo crea una versión nueva (D-10).
- CA5: un tipo desactivado no admite solicitudes nuevas; las abiertas continúan.

### HU-019: Flujos de aprobación de uno o dos niveles
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-017 | **Traza:** RF-005.04, RN-006
**Como** Administrador empresarial, **quiero** configurar flujos secuenciales, **para** que cada solicitud pase por los responsables correctos.
- CA1: un flujo por tipo, con 1 o 2 etapas en R1; el modelo admite hasta 5.
- CA2: aprobador por usuario, por rol limitado al área del solicitante o a toda la empresa, o por jerarquía (HU-013).
- CA3: un flujo no se activa si alguna etapa no puede resolver aprobadores con permiso de aprobar.
- CA4: el flujo se versiona (D-10).
- CA5: no se puede enviar una solicitud de un tipo sin flujo activo.

### HU-013: Resolución de aprobadores por jerarquía
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-012, HU-019 | **Traza:** RF-003.04, RN-005, RN-006
**Como** Administrador empresarial, **quiero** resolver aprobadores según el organigrama, **para** no fijarlos por cada colaborador.
- CA1: opciones: "jefe del área del solicitante" y "jefe del área superior".
- CA2: los aprobadores se resuelven al iniciar cada etapa; se excluye al solicitante (D-04) y a usuarios inactivos o sin permiso.
- CA3: sin candidato válido, se escala al jefe del área superior; si no existe, al aprobador de respaldo; si tampoco, la etapa queda "sin aprobador" y se notifica al administrador.
- CA4: una misma persona no decide dos etapas seguidas de la misma solicitud; se aplica el mismo escalamiento.

### HU-034: Adjuntos seguros en solicitudes
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-017 | **Traza:** RF-009.01, RF-009.03, RF-009.07, RN-008
**Como** usuario autorizado, **quiero** adjuntar y descargar archivos, **para** sustentar mis solicitudes.
- CA1: se aplican las reglas de D-11; un archivo de 0 bytes o con extensión que no corresponde al contenido se rechaza.
- CA2: el almacenamiento es privado; la descarga usa un enlace que expira en 5 min, emitido tras validar permisos.
- CA3: el adjunto hereda los permisos de la solicitud; uno marcado como sensible exige además `documentos.sensibles`.
- CA4: un archivo no se descarga hasta pasar el antimalware.
- CA5: en Borrador u Observada se pueden quitar adjuntos; después del envío no se borran.
- CA6: una carga interrumpida no deja registros ni archivos huérfanos.

### HU-018: Borrador y envío de solicitudes
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-013, HU-019, HU-034 | **Traza:** RF-005.01, RF-005.03, RN-003
**Como** Colaborador, **quiero** guardar y enviar solicitudes, **para** iniciar un requerimiento con seguimiento.
- CA1: un borrador admite campos incompletos y solo lo ve su autor.
- CA2: al enviar se validan campos y adjuntos y la solicitud pasa a En revisión.
- CA3: el código `SOL-AAAA-NNNNNN` se asigna en el primer envío, es único por empresa, reinicia cada año según la zona horaria de la empresa y no se reutiliza.
- CA4: `Dado` un doble envío o reintento, `entonces` existe una sola solicitud, un solo código y una sola notificación.
- CA5: la solicitud conserva el área del solicitante al momento del envío.

### HU-020: Aprobar, rechazar u observar
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-018 | **Traza:** RF-005.06, RF-005.09, RF-005.11, RN-004, RN-005
**Como** aprobador, **quiero** decidir una solicitud con comentarios, **para** continuar o corregir el proceso.
- CA1: solo decide un aprobador de la etapa actual con permiso vigente; nunca el solicitante.
- CA2: rechazar y observar exigen comentario de 10 a 2000 caracteres; aprobar lo admite opcional.
- CA3: la transición sigue 4.1.
- CA4: `Dadas` dos decisiones simultáneas, `entonces` solo se registra la primera y la otra recibe 409 con el estado actual.
- CA5: cada decisión guarda usuario, fecha, etapa, resultado y comentario, sin posibilidad de edición.
- CA6: un fallo de correo no revierte la decisión.

### HU-055: Subsanación de solicitudes observadas
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-020 | **Traza:** RF-005.07
**Como** Colaborador, **quiero** corregir y reenviar una solicitud observada, **para** que continúe sin empezar de nuevo.
- CA1: el solicitante ve el comentario y puede editar campos y adjuntos con la versión de formulario original.
- CA2: al reenviar vuelve a la etapa que observó y se reinicia el plazo de esa etapa.
- CA3: conserva su código y el historial muestra los cambios de cada reenvío.
- CA4: las aprobaciones de etapas anteriores se mantienen, salvo que cambie el importe principal; en ese caso el flujo reinicia desde la primera etapa.

### HU-056: Cancelación de solicitudes
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-018 | **Traza:** RF-005.08, RN-003
**Como** Colaborador, **quiero** cancelar una solicitud que ya no necesito, **para** que nadie la procese.
- CA1: solo el solicitante, en Borrador u Observada.
- CA2: se exige motivo si ya tenía código.
- CA3: Cancelada es final y conserva historial y adjuntos.
- CA4: si se intenta cancelar mientras cambió de estado, se responde 409.

### HU-021: Estado e historial de solicitudes
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-020 | **Traza:** RF-005.08, RF-005.09
**Como** Colaborador, **quiero** ver el estado y la línea de tiempo, **para** saber dónde está mi solicitud.
- CA1: muestra creación, envíos, decisiones, observaciones, reenvíos, reasignaciones, cancelación y cierre, con fecha y responsable.
- CA2: indica la etapa actual, los aprobadores pendientes y el plazo.
- CA3: el listado filtra por código, tipo, estado y fechas, respetando el alcance del usuario.

### HU-022: Plazos y alertas de aprobación
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-020, HU-041 | **Traza:** RF-005.10
**Como** Administrador empresarial, **quiero** plazos por etapa, **para** evitar cuellos de botella.
- CA1: plazo opcional por etapa de 1 a 720 horas calendario.
- CA2: la etapa se marca Vencida al superar el instante límite; en el instante exacto aún está en plazo.
- CA3: se notifica una sola vez a los aprobadores y al superior.
- CA4: el vencimiento no aprueba ni rechaza automáticamente.
- CA5: sin plazo configurado, la solicitud nunca figura como vencida.

### HU-058: Reasignación de aprobaciones pendientes
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-020 | **Traza:** RF-005.05, RF-005.11, RN-005
**Como** Administrador empresarial, **quiero** reasignar una etapa pendiente, **para** que no quede detenida.
- CA1: el nuevo aprobador debe estar activo, tener permiso y no ser el solicitante.
- CA2: se exige motivo y queda en historial y auditoría.
- CA3: reasignar no decide la solicitud ni reinicia el plazo.
- CA4: las etapas "sin aprobador" aparecen en una bandeja del administrador.

### HU-040: Centro de notificaciones
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-002 | **Traza:** RF-012.01, RF-012.04, RN-009
**Como** usuario, **quiero** un centro de notificaciones, **para** conocer mis pendientes.
- CA1: contador de no leídas, con "99+" como tope visual.
- CA2: se puede marcar una o todas como leídas.
- CA3: al abrir una notificación se revalidan permisos; sin acceso se informa sin revelar datos.
- CA4: aparece como máximo 60 s después del evento, sin recargar la página.

### HU-041: Notificaciones por correo
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-040 | **Traza:** RF-012.02, RF-012.03, RN-009
**Como** usuario, **quiero** avisos por correo de los eventos críticos, **para** enterarme sin estar conectado.
- CA1: se envían los eventos R1 de la sección 5 con el contenido permitido allí.
- CA2: el envío es asíncrono, con 3 reintentos y espera creciente.
- CA3: un mismo evento no genera correos duplicados.
- CA4: no se envía a usuarios inactivos.

### HU-014: Dashboard de solicitudes por rol
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-021, HU-022 | **Traza:** RF-004.01, RF-004.02, RN-010
**Como** usuario, **quiero** un resumen según mi rol, **para** conocer el estado operativo.
- CA1: tarjetas: Pendientes (En revisión), Observadas, Aprobadas, Rechazadas y Vencidas (marca sobre Pendientes, no se suma al total).
- CA2: quien aprueba ve además "Por aprobar".
- CA3: las cifras respetan el alcance y coinciden con el listado filtrado.
- CA4: sin datos se muestran ceros y un mensaje de estado vacío.

### HU-042: Listado y exportación básica de solicitudes
**Fase:** R1 | **Prioridad:** P0 | **Depende de:** HU-021 | **Traza:** RF-013.01, RF-013.02, RF-013.03, RF-013.07
**Como** Jefe de área o Analista, **quiero** filtrar y exportar solicitudes, **para** analizar la gestión.
- CA1: filtros por periodo, área, responsable, tipo y estado.
- CA2: exporta en XLSX y CSV UTF-8 exactamente lo filtrado y autorizado, hasta 50 000 filas.
- CA3: exportar exige permiso, neutraliza fórmulas y se audita.
- CA4: sin resultados, genera solo los encabezados.

## R2 — Primera versión comercial

### HU-007: Plan contratado y vigencia
**Fase:** R2 | **Prioridad:** P1 | **Depende de:** HU-003 | **Traza:** RF-001.06
**Como** Superadministrador SaaS, **quiero** registrar el plan y su vigencia, **para** gestionar la relación comercial.
- CA1: plan, fecha de inicio, fecha de fin y estado según 4.2.
- CA2: la fecha de fin es posterior al inicio; una sola suscripción vigente por empresa.
- CA3: vencer no suspende la empresa automáticamente; genera aviso al Superadministrador.

### HU-011: Historial de actividad de usuarios
**Fase:** R2 | **Prioridad:** P1 | **Depende de:** HU-046, HU-008 | **Traza:** RF-002.08
**Como** Administrador empresarial, **quiero** consultar la actividad de un usuario, **para** supervisar el uso.
- CA1: cronología filtrable por fecha y tipo de acción, tomada de la auditoría.
- CA2: requiere permiso de auditoría y solo muestra usuarios de la empresa.

### HU-067: Valores anteriores y nuevos en auditoría
**Fase:** R2 | **Prioridad:** P1 | **Depende de:** HU-046 | **Traza:** RF-015.03
**Como** Auditor, **quiero** ver qué cambió, **para** investigar modificaciones.
- CA1: aplica a empresa, usuarios, roles, flujos, solicitudes, proveedores, órdenes de compra, gastos y presupuestos.
- CA2: guarda solo los campos cambiados, enmascarando secretos y datos bancarios.

### HU-047: Consulta de auditoría
**Fase:** R2 | **Prioridad:** P1 | **Depende de:** HU-067 | **Traza:** RF-015.05
**Como** Auditor, **quiero** filtrar y exportar la bitácora, **para** atender revisiones.
- CA1: filtros por fechas, usuario, entidad, acción y resultado.
- CA2: solo con permiso de auditoría; la consulta y la exportación se auditan.

### HU-073: Retención, exportación y supresión de datos
**Fase:** R2 | **Prioridad:** P1 | **Depende de:** HU-047 | **Traza:** RNF-008, RNF-022
**Como** Administrador empresarial, **quiero** atender solicitudes sobre datos personales, **para** cumplir la normativa.
- CA1: exporta los datos personales de un usuario en formato legible.
- CA2: la supresión anonimiza según D-19, requiere confirmación doble y no rompe referencias.
- CA3: exporta los datos de la empresa al finalizar el contrato.
- CA4: la política de retención es configurable por el Superadministrador y su ejecución se audita.
- CA5: existe un procedimiento documentado de respuesta a incidentes y de atención a titulares.

### HU-057: Cierre de solicitudes y cambios posteriores
**Fase:** R2 | **Prioridad:** P1 | **Depende de:** HU-021, HU-067 | **Traza:** RF-005.08, RN-007
**Como** Analista administrativo, **quiero** cerrar solicitudes atendidas, **para** distinguirlas de las pendientes de ejecución.
- CA1: solo Aprobada o Rechazada pasan a Cerrada.
- CA2: modificar una solicitud Cerrada exige el permiso `solicitudes.modificar_cerradas`, motivo y auditoría con valores anteriores y nuevos.
- CA3: las decisiones registradas nunca se modifican.

### HU-059: Delegación por ausencia
**Fase:** R2 | **Prioridad:** P1 | **Depende de:** HU-058 | **Traza:** RF-005.05, RN-005
**Como** aprobador, **quiero** delegar durante mi ausencia, **para** no detener procesos.
- CA1: delegado activo con permiso, con fecha de inicio y fin de hasta 90 días.
- CA2: sin delegaciones en cadena ni circulares.
- CA3: el delegado no puede decidir sus propias solicitudes; el historial indica "en nombre de".

### HU-060: Reglas de enrutamiento condicionales
**Fase:** R2 | **Prioridad:** P1 | **Depende de:** HU-019 | **Traza:** RF-005.05, RN-006
**Como** Administrador empresarial, **quiero** rutas según área, importe o tipo, **para** ajustar el control al riesgo.
- CA1: hasta 5 etapas y condiciones combinables.
- CA2: rangos con límite inferior incluido y superior excluido; no se admiten solapamientos.
- CA3: existe una ruta por defecto obligatoria.
- CA4: un importe en otra moneda se convierte a la moneda base antes de evaluar.
- CA5: se puede simular la ruta antes de activar el flujo.

### HU-078: Calendario laboral y plazos en días hábiles
**Fase:** R2 | **Prioridad:** P1 | **Depende de:** HU-022 | **Traza:** RF-005.10, RNF-021
**Como** Administrador empresarial, **quiero** plazos en días hábiles, **para** reflejar la jornada real.
- CA1: se configuran días laborables y feriados por empresa.
- CA2: los feriados y días no laborables no consumen plazo, según la zona horaria de la empresa.
- CA3: cambiar el calendario no altera plazos ya vencidos.

### HU-064: Preferencias de notificación
**Fase:** R2 | **Prioridad:** P1 | **Depende de:** HU-041 | **Traza:** RF-012.02
**Como** usuario, **quiero** elegir canales por tipo de evento, **para** recibir solo lo útil.
- CA1: configurable por evento y canal.
- CA2: invitación, recuperación y avisos de seguridad no se pueden desactivar.

### HU-016: Filtros y detalle desde el dashboard
**Fase:** R2 | **Prioridad:** P1 | **Depende de:** HU-014 | **Traza:** RF-004.05, RF-004.06, RF-004.07
**Como** Gerente o Jefe de área, **quiero** filtrar y profundizar, **para** analizar desviaciones.
- CA1: filtros por periodo, área y estado aplicados a todos los widgets compatibles.
- CA2: al hacer clic se abre el listado con los mismos filtros y las mismas cifras.
- CA3: muestra fecha y hora de actualización y botón de refresco.

### HU-043: Indicadores de aprobación y cumplimiento
**Fase:** R2 | **Prioridad:** P1 | **Depende de:** HU-078 | **Traza:** RF-013.05
**Como** Gerente general, **quiero** tiempos y cumplimiento, **para** evaluar eficiencia.
- CA1: tiempo promedio y mediana desde el inicio de cada etapa hasta su decisión, por tipo, área y aprobador.
- CA2: cumplimiento = etapas decididas en plazo / etapas decididas con plazo; sin datos se muestra "sin información".
- CA3: se excluyen canceladas y periodos de suspensión.

### HU-063: Repositorio documental
**Fase:** R2 | **Prioridad:** P1 | **Depende de:** HU-034 | **Traza:** RF-009.01, RF-009.02, RF-009.03, RF-009.04, RF-009.08
**Como** usuario autorizado, **quiero** clasificar, versionar y buscar documentos, **para** centralizar la evidencia.
- CA1: asociación a empresa, área, solicitud u operación, con categorías y etiquetas.
- CA2: una nueva versión no sobrescribe la anterior; se guarda autor y fecha.
- CA3: búsqueda por nombre, categoría, etiqueta y entidad, limitada por permisos.
- CA4: eliminar es lógico; carga, descarga, cambio y eliminación quedan en trazabilidad.

### HU-061: Centros de costo
**Fase:** R2 | **Prioridad:** P1 | **Depende de:** HU-012 | **Traza:** RF-006.02, RF-008.02
**Como** Responsable financiero, **quiero** administrar centros de costo, **para** imputar compras y gastos.
- CA1: código único por empresa, nombre, área asociada y estado.
- CA2: uno con movimientos se desactiva, no se elimina; inactivo no admite operaciones nuevas.

### HU-023: Catálogo de proveedores
**Fase:** R2 | **Prioridad:** P1 | **Depende de:** HU-009 | **Traza:** RF-006.01
**Como** Responsable de compras, **quiero** mantener proveedores, **para** tener un directorio confiable.
- CA1: razón social, identificador tributario, país, rubro, contacto, condiciones de pago, cuenta y estado.
- CA2: identificador tributario único por país dentro de la empresa.
- CA3: la cuenta se cifra y se muestra enmascarada.
- CA4: un proveedor inactivo no puede usarse en órdenes nuevas.

### HU-024: Solicitudes de compra
**Fase:** R2 | **Prioridad:** P1 | **Depende de:** HU-060, HU-061 | **Traza:** RF-006.02, RF-006.03, RF-006.09
**Como** Colaborador o Analista, **quiero** registrar solicitudes de compra con líneas, **para** controlar adquisiciones.
- CA1: es un tipo de solicitud del sistema y usa el mismo motor de estados y aprobación.
- CA2: área, centro de costo, justificación y entre 1 y 200 líneas (bien o servicio, descripción, cantidad > 0, unidad, precio estimado ≥ 0, tasa de impuesto).
- CA3: los totales se calculan en el backend según D-15 y el total es el importe principal.
- CA4: admite cotizaciones referenciales y especificaciones adjuntas.

### HU-025: Órdenes de compra
**Fase:** R2 | **Prioridad:** P1 | **Depende de:** HU-023, HU-024 | **Traza:** RF-006.06, RF-006.09
**Como** Responsable de compras, **quiero** emitir órdenes desde solicitudes aprobadas, **para** formalizar pedidos.
- CA1: solo desde solicitudes de compra Aprobadas; puede haber varias órdenes sin superar la cantidad aprobada por línea.
- CA2: código `OC-AAAA-NNNNNN` único por empresa.
- CA3: si el total de las órdenes supera el aprobado en más de la tolerancia (0 % por defecto), no se emite.
- CA4: una orden Emitida no se edita: se anula con motivo (sin recepciones) y se crea otra.
- CA5: exporta a PDF y admite comprobantes adjuntos.

### HU-031: Gastos administrativos
**Fase:** R2 | **Prioridad:** P1 | **Depende de:** HU-061, HU-063 | **Traza:** RF-008.01, RF-008.02, RF-008.03, RF-008.08
**Como** Responsable financiero o Analista, **quiero** registrar gastos con sustento, **para** controlar egresos.
- CA1: catálogo de categorías y tipos, desactivables.
- CA2: fecha no futura, importe > 0 con máximo 2 decimales, moneda, tipo de cambio si difiere de la base, categoría, área, centro de costo y comprobantes.
- CA3: advierte posibles duplicados (mismo proveedor, número de comprobante e importe).
- CA4: historial de modificaciones y decisiones; no reemplaza la contabilidad.

### HU-062: Aprobación de gastos
**Fase:** R2 | **Prioridad:** P1 | **Depende de:** HU-031, HU-060 | **Traza:** RF-008.08, RN-005
**Como** Responsable financiero, **quiero** que los gastos pasen por aprobación, **para** controlar lo ejecutado.
- CA1: usa el motor de flujos con las reglas D-04 y D-05 y los estados de 4.2.
- CA2: un gasto Aprobado no se edita; se anula con motivo y permiso especial.
- CA3: solo los gastos Aprobados cuentan como ejecutados.

### HU-015: Indicadores de gastos y compras
**Fase:** R2 | **Prioridad:** P1 | **Depende de:** HU-016, HU-025, HU-062 | **Traza:** RF-004.03, RF-004.04
**Como** Gerente o Responsable financiero, **quiero** indicadores de gastos y compras, **para** monitorear la operación.
- CA1: gasto aprobado por mes, área y categoría (barras); órdenes por estado y monto emitido.
- CA2: importes en moneda base.
- CA3: solo con módulo habilitado y permiso.
- CA4: presupuesto e inventario se incorporan con HU-033 y HU-029.

### HU-036: Tareas
**Fase:** R2 | **Prioridad:** P1 | **Depende de:** HU-021, HU-040 | **Traza:** RF-010.01, RF-010.02, RF-010.03, RF-010.04, RF-010.05
**Como** Jefe de área o Analista, **quiero** crear y seguir tareas, **para** coordinar el trabajo.
- CA1: título, descripción, prioridad (Baja, Media, Alta), fecha límite y responsable usuario o área.
- CA2: una tarea de área la toma un integrante, que queda como responsable.
- CA3: estados según 4.2 y comentarios.
- CA4: asociable a solicitud o proceso; asociarla no otorga acceso al registro.
- CA5: vistas pendientes, vencidas y completadas.

## R3 — Expansión

### HU-070: Consumo por empresa
**Fase:** R3 | **Prioridad:** P2 | **Depende de:** HU-007 | **Traza:** RF-001.07
**Como** Superadministrador SaaS, **quiero** ver el consumo, **para** gestionar límites.
- CA1: usuarios activos e invitados, almacenamiento usado y módulos habilitados.
- CA2: actualizado al menos cada hora, con fecha de corte.

### HU-050: Planes, límites y suscripciones
**Fase:** R3 | **Prioridad:** P2 | **Depende de:** HU-070 | **Traza:** RF-017.01, RF-017.02, RF-017.03, RF-017.05
**Como** Superadministrador SaaS, **quiero** administrar planes, **para** operar el modelo SaaS.
- CA1: planes con límites de usuarios, almacenamiento y módulos.
- CA2: alta, renovación, cambio, suspensión y cancelación con historial.
- CA3: al llegar al límite se impide crear, también ante peticiones simultáneas; lo existente no se borra.
- CA4: un cambio a un plan menor con exceso de consumo se permite con aviso y bloquea nuevas altas.

### HU-051: Portal "Mi plan"
**Fase:** R3 | **Prioridad:** P2 | **Depende de:** HU-050 | **Traza:** RF-017.04
**Como** Administrador empresarial, **quiero** ver mi plan y consumo, **para** anticipar renovaciones.
- CA1: plan, vigencia y barras de consumo contra límites.
- CA2: avisa al 80 % y 100 % de cada límite.

### HU-026: Cotizaciones y comparación
**Fase:** R3 | **Prioridad:** P2 | **Depende de:** HU-025 | **Traza:** RF-006.04, RF-006.05
**Como** Responsable de compras, **quiero** comparar cotizaciones, **para** elegir con transparencia.
- CA1: se solicitan y registran por proveedor, con precio, moneda, plazo, condiciones, vigencia y adjunto.
- CA2: compara en moneda base desde 2 cotizaciones y resalta menor precio y plazo, incluidos empates.
- CA3: elegir una que no sea la más barata exige justificación; una vencida no puede elegirse.

### HU-028: Almacenes y catálogo de productos
**Fase:** R3 | **Prioridad:** P2 | **Depende de:** HU-009 | **Traza:** RF-007.01, RF-007.02, RF-007.05
**Como** Responsable de almacén, **quiero** registrar almacenes y productos, **para** estructurar las existencias.
- CA1: almacenes con código único y ubicaciones.
- CA2: producto con SKU único por empresa, nombre, categoría, unidad y decimales permitidos.
- CA3: mínimo y máximo por producto y almacén, con 0 ≤ mínimo ≤ máximo.

### HU-029: Movimientos, existencias y alertas
**Fase:** R3 | **Prioridad:** P2 | **Depende de:** HU-028, HU-016 | **Traza:** RF-007.03, RF-007.04, RF-007.06, RF-007.09
**Como** Responsable de almacén, **quiero** registrar movimientos, **para** conocer el stock real.
- CA1: entrada, salida, transferencia y ajuste, con cantidad > 0, motivo y responsable.
- CA2: la actualización es transaccional y con bloqueo; salidas simultáneas nunca dejan stock negativo.
- CA3: una transferencia es atómica y exige almacenes distintos.
- CA4: los movimientos no se editan; se corrigen con un movimiento inverso.
- CA5: alerta al cruzar a stock ≤ mínimo, sin repetirse hasta recuperarse.
- CA6: kardex por producto y almacén, y widget de stock mínimo en el dashboard.

### HU-030: Activos y mantenimientos
**Fase:** R3 | **Prioridad:** P2 | **Depende de:** HU-028 | **Traza:** RF-007.07, RF-007.08, RF-007.09
**Como** Responsable de almacén, **quiero** controlar activos, **para** conocer ubicación y responsable.
- CA1: código único, descripción, serie, ubicación, responsable y estado según 4.2.
- CA2: un activo tiene un responsable a la vez; uno dado de baja no se asigna.
- CA3: mantenimientos preventivos y correctivos con fecha, detalle y costo; historial inmutable.

### HU-027: Recepciones e historial de compras
**Fase:** R3 | **Prioridad:** P2 | **Depende de:** HU-025, HU-029 | **Traza:** RF-006.07, RF-006.08
**Como** Responsable de compras o almacén, **quiero** registrar recepciones, **para** verificar entregas.
- CA1: cantidades por línea sin superar lo pendiente; actualiza el estado de la orden.
- CA2: para bienes inventariables genera la entrada al almacén una sola vez.
- CA3: historial por proveedor, área y fechas, con montos en moneda base.

### HU-032: Rendiciones de gastos
**Fase:** R3 | **Prioridad:** P2 | **Depende de:** HU-062 | **Traza:** RF-008.03, RF-008.04
**Como** Colaborador, **quiero** rendir varios gastos juntos, **para** sustentar viáticos.
- CA1: uno o más ítems con comprobante; el total se calcula en moneda base.
- CA2: un comprobante no puede estar en dos rendiciones vigentes.
- CA3: usa el flujo de aprobación; al aprobarse impacta lo ejecutado una sola vez.

### HU-033: Presupuestos y desviaciones
**Fase:** R3 | **Prioridad:** P2 | **Depende de:** HU-062, HU-016 | **Traza:** RF-008.05, RF-008.06, RF-008.07
**Como** Responsable financiero, **quiero** presupuestos y alertas, **para** prevenir sobregiros.
- CA1: presupuesto aprobado por periodo, área y categoría, sin duplicados; sus cambios dejan historial.
- CA2: ejecutado, saldo y desviación solo con gastos Aprobados; un presupuesto 0 no produce división por cero.
- CA3: umbrales configurables (80 % y 100 % por defecto) con una alerta por cruce.
- CA4: informa el sobregiro, no bloquea el gasto; incluye widget en el dashboard.

### HU-035: Vencimiento de documentos
**Fase:** R3 | **Prioridad:** P2 | **Depende de:** HU-063 | **Traza:** RF-009.05, RF-009.06
**Como** Analista, **quiero** alertas de vencimiento, **para** renovar a tiempo.
- CA1: fecha de vencimiento, anticipación (30 días por defecto) y responsables.
- CA2: una alerta por anticipación y otra al vencer; renovar reinicia las alertas.

### HU-037: Avisos de tareas
**Fase:** R3 | **Prioridad:** P2 | **Depende de:** HU-036, HU-064 | **Traza:** RF-010.06
**Como** Colaborador, **quiero** avisos de mis tareas, **para** cumplir plazos.
- CA1: aviso al asignar, 24 h antes y al vencer.
- CA2: no se avisa sobre tareas completadas o canceladas.

### HU-065: Recordatorios y registro de envíos
**Fase:** R3 | **Prioridad:** P2 | **Depende de:** HU-064 | **Traza:** RF-012.05, RF-012.06
**Como** Administrador empresarial, **quiero** configurar recordatorios y ver envíos, **para** asegurar que los avisos lleguen.
- CA1: frecuencia y número máximo de recordatorios por evento.
- CA2: registra estado Pendiente, Enviado o Fallido, intentos y causa.

### HU-038: Reglas de automatización
**Fase:** R3 | **Prioridad:** P2 | **Depende de:** HU-036 | **Traza:** RF-011.01, RF-011.02, RF-011.03, RF-011.04, RF-011.06
**Como** Administrador empresarial, **quiero** reglas de evento, condición y acción, **para** eliminar tareas repetitivas.
- CA1: disparadores: creación, actualización y cambio de estado.
- CA2: acciones: notificar, crear tarea, asignar e iniciar flujo. Ninguna aprueba, rechaza ni mueve dinero.
- CA3: activar y desactivar sin perder configuración.
- CA4: las acciones respetan permisos y empresa; las cadenas se cortan al tercer nivel.

### HU-039: Ejecuciones, reintentos e idempotencia
**Fase:** R3 | **Prioridad:** P2 | **Depende de:** HU-038 | **Traza:** RF-011.05, RF-011.07, RN-011
**Como** Administrador empresarial, **quiero** ver las ejecuciones, **para** confiar en las automatizaciones.
- CA1: regla, evento, fecha, estado y error.
- CA2: una ejecución por regla y evento.
- CA3: 3 reintentos con espera creciente ante fallos transitorios y luego estado Fallida con reintento manual.

### HU-048: Credenciales de integración
**Fase:** R3 | **Prioridad:** P2 | **Depende de:** HU-077, HU-046 | **Traza:** RF-016.04, RNF-006
**Como** Administrador empresarial, **quiero** gestionar credenciales, **para** conectar sistemas de forma segura.
- CA1: cifradas en gestor de secretos; se muestran una sola vez.
- CA2: tienen alcance, expiración, rotación y revocación inmediata.
- CA3: se construye antes que cualquier otra historia de integración.

### HU-068: API pública documentada
**Fase:** R3 | **Prioridad:** P2 | **Depende de:** HU-048 | **Traza:** RF-016.01, RNF-020
**Como** integrador, **quiero** una API estable, **para** conectar sistemas corporativos.
- CA1: OpenAPI versionado y entorno de pruebas.
- CA2: cada credencial opera solo en su empresa y alcance.
- CA3: un cambio incompatible publica una versión nueva y avisa con 90 días.

### HU-069: Límites y registro de integraciones
**Fase:** R3 | **Prioridad:** P2 | **Depende de:** HU-068 | **Traza:** RF-016.05, RF-016.06
**Como** Administrador empresarial, **quiero** límites y registros, **para** controlar el consumo y diagnosticar errores.
- CA1: límite por credencial; el exceso devuelve 429 con `Retry-After`.
- CA2: registro de fecha, operación, resultado y error, sin secretos, consultable por 90 días.

### HU-049: Microsoft 365, Google Workspace y n8n
**Fase:** R3 | **Prioridad:** P2 | **Depende de:** HU-069 | **Traza:** RF-016.02, RF-016.03
**Como** Administrador empresarial, **quiero** conectar herramientas externas, **para** integrar correo, calendario y flujos.
- CA1: OAuth 2.0 con los permisos mínimos; desconectar revoca los tokens.
- CA2: alcance inicial: eventos de calendario para plazos y tareas, y envío de correo.
- CA3: webhooks firmados con marca de tiempo, reintentos e identificador de evento.
- CA4: se validan los destinos para impedir llamadas a redes internas.

### HU-066: Tendencias y reportes en PDF
**Fase:** R3 | **Prioridad:** P2 | **Depende de:** HU-043, HU-015 | **Traza:** RF-013.04, RF-013.06
**Como** Gerente general, **quiero** tendencias y reportes en PDF, **para** presentar la evolución.
- CA1: evolución mensual y trimestral de hasta 24 meses.
- CA2: el PDF respeta filtros y permisos e indica fecha y autor.

## R4 — Evolución

### HU-044: Asistente de IA con permisos y fuentes
**Fase:** R4 | **Prioridad:** P3 | **Depende de:** HU-063, HU-072 | **Traza:** RF-014.01, RF-014.02, RF-014.03, RF-014.06, RN-012
**Como** usuario autorizado, **quiero** consultar en lenguaje natural, **para** obtener respuestas basadas en datos reales.
- CA1: la recuperación filtra por empresa y permisos antes de enviar contexto al modelo.
- CA2: cita las fuentes y declara cuando falta información.
- CA3: solo lectura: no dispone de acciones que aprueben, rechacen o ejecuten operaciones.
- CA4: las instrucciones contenidas en documentos se tratan como datos; hay pruebas de inyección de instrucciones.
- CA5: el proveedor se usa tras una capa de abstracción y sin entrenar con datos de clientes.

### HU-072: Registro de interacciones con IA
**Fase:** R4 | **Prioridad:** P3 | **Depende de:** HU-046 | **Traza:** RF-014.07
**Como** Auditor, **quiero** registrar el uso de la IA, **para** auditar cumplimiento.
- CA1: usuario, fecha, consulta, respuesta, fuentes, modelo y consumo.
- CA2: se aplica la retención de D-19 y acceso restringido.

### HU-045: Resúmenes y anomalías
**Fase:** R4 | **Prioridad:** P3 | **Depende de:** HU-044 | **Traza:** RF-014.04, RF-014.05
**Como** Gerente o Auditor, **quiero** resúmenes y alertas de anomalías, **para** acelerar el análisis.
- CA1: resume solicitudes, documentos y reportes autorizados, con enlace a la fuente.
- CA2: cada anomalía explica su criterio (por ejemplo, importe mayor a 3 veces la mediana de su categoría en 12 meses).
- CA3: son informativas y requieren revisión humana.

### HU-071: Pasarela de pagos
**Fase:** R4 | **Prioridad:** P3 | **Depende de:** HU-051 | **Traza:** RF-017.06
**Como** Administrador empresarial, **quiero** pagar la suscripción en línea, **para** mantener el servicio activo.
- CA1: la tarjeta se captura en el entorno del proveedor; NEXUS no la almacena.
- CA2: los webhooks se verifican y procesan de forma idempotente.
- CA3: un cobro fallido avisa y reintenta; la suspensión exige 15 días de gracia.

---

## 8. Plan de construcción

| Fase | Orden sugerido | Condición de salida |
|---|---|---|
| R0 | HU-077, 005, 046 | Prueba de aislamiento entre dos empresas en CI |
| R1 | HU-075, 074, 076 · 001, 052, 053 · 003, 054, 004, 006 · 012, 009, 008, 010, 002 · 017, 019, 013, 034, 018 · 020, 055, 056, 021, 058 · 040, 041, 022 · 014, 042 | Criterios del MVP, restauración probada y p95 ≤ 3 s |
| R2 | HU-007, 011, 067, 047, 073, 057 · 059, 060, 078, 064 · 016, 043 · 063, 061, 023, 024, 025, 031, 062, 015, 036 | Flujos de compra y gasto de extremo a extremo |
| R3 | HU-070, 050, 051 · 028, 029, 030, 026, 027 · 032, 033, 035 · 037, 065, 038, 039 · 048, 068, 069, 049, 066 | Límites de plan y seguridad de integraciones verificados |
| R4 | HU-072, 044, 045, 071 | Pruebas de permisos e inyección de instrucciones aprobadas |

La historia HU-076 se verifica al final de R1, cuando existan los flujos que debe medir.

## 9. Cobertura de reglas de negocio

| Regla | Historias |
|---|---|
| RN-001 | HU-005 |
| RN-002 | HU-005 |
| RN-003 | HU-018, HU-056 |
| RN-004 | HU-020 |
| RN-005 | HU-013, HU-020, HU-058, HU-059, HU-062 |
| RN-006 | HU-019, HU-013, HU-060 |
| RN-007 | HU-057 |
| RN-008 | HU-034 |
| RN-009 | HU-040, HU-041 |
| RN-010 | HU-014 |
| RN-011 | HU-039 |
| RN-012 | HU-044 |

Los requisitos RNF-005, RNF-012 a RNF-015 y RNF-019 se aplican a todas las historias mediante la sección 2. El cumplimiento de usabilidad (RNF-012) se valida con una prueba en la que al menos 8 de 10 usuarios no técnicos crean y envían una solicitud sin ayuda en menos de 5 minutos `[SUPUESTO]`.
