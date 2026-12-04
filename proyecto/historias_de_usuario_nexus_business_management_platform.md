# Catálogo de Historias de Usuario — NEXUS Business Management Platform

**Versión:** 1.0  
**Fecha:** 03 de diciembre de 2026  
**Documento base:** `Lista_requerimientos_nexus_business_management.md` (v1.0)  
**Objetivo:** Proveer el backlog completo y trazable de historias de usuario para la implementación incremental (MVP y fases posteriores) de la plataforma SaaS multiempresa NEXUS.

---

## 1. Convenciones y Criterios Transversales (Definition of Done)

### 1.1 Niveles de Prioridad y Fases
* **`P0` [MVP - Crítico]:** Indispensable para el lanzamiento del MVP y la seguridad base.
* **`P1` [Alto]:** Necesario para la primera versión comercial completa.
* **`P2` [Medio]:** Ampliación funcional posterior al lanzamiento comercial.
* **`P3` [Futuro]:** Capacidades avanzadas de evolución e IA.

### 1.2 Definition of Done (DoD) Global (Mapeo de RNF)
Para evitar redundancia, toda historia de usuario se considerará terminada únicamente si cumple con los siguientes requerimientos no funcionales transversales:
* **Seguridad y Aislamiento (`RNF-001` a `RNF-008`, `RN-001`, `RN-002`):** Comunicación vía HTTPS/TLS; validación estricta de permisos en el backend (nunca solo en UI); aislamiento estricto de datos por `empresa_id` en consultas, archivos y procesos; protección contra OWASP Top 10 (XSS, CSRF, inyección).
* **Integridad y Trazabilidad (`RNF-019`):** Uso de transacciones en operaciones críticas; registro automático de `id`, `empresa_id`, `estado`, `creado_por`, `fecha_creacion`, `modificado_por` y `fecha_modificacion`.
* **UX/UI y Responsive (`RNF-012` a `RNF-015`):** Interfaz consistente y adaptada a escritorio, tablet y móvil; formularios con indicadores de campos obligatorios y mensajes claros de error/éxito/estado vacío; confirmaciones en acciones críticas; listados con búsqueda, filtros, ordenamiento y paginación.
* **Calidad y Rendimiento (`RNF-010`, `RNF-016`, `RNF-024`):** Tiempo de respuesta objetivo $\le 3\text{s}$ en operaciones estándar; pruebas unitarias, de integración y E2E automatizadas para flujos críticos.

---

## EP-00: Fundamentos de Plataforma, Autenticación y Seguridad Base

### HU-001: Inicio de sesión seguro y gestión de sesiones
* **Trazabilidad:** `RNF-002`, `RNF-007`, `Sección 9` | **Prioridad:** `P0` [MVP]
* **Historia:** **Como** Usuario de la plataforma (cualquier actor), **quiero** iniciar sesión con mis credenciales de forma segura, **para** acceder únicamente a las empresas y módulos a los que estoy autorizado.
* **Criterios de aceptación:**
  * La pantalla de inicio de sesión valida correo y contraseña.
  * Las contraseñas se verifican contra hashes seguros (nunca texto plano).
  * Al autenticarse, se emite un token de sesión con política de expiración definida.
  * Si el usuario está inactivo, suspendido o su empresa está inactiva, el acceso es denegado con un mensaje claro.
  * El usuario puede cerrar sesión manualmente, revocando el token activo.

### HU-002: Navegación dinámica basada en módulos y permisos
* **Trazabilidad:** `RNF-003`, `Sección 9` | **Prioridad:** `P0` [MVP]
* **Historia:** **Como** Usuario autenticado, **quiero** visualizar un menú principal, encabezado, perfil y acceso a notificaciones adaptados a mis permisos y a los módulos habilitados de mi empresa, **para** navegar de forma intuitiva sin ver opciones que no puedo utilizar.
* **Criterios de aceptación:**
  * El menú lateral/superior solo renderiza los módulos contratados/habilitados por la empresa y autorizados para el rol del usuario.
  * Si un usuario intenta acceder directamente por URL a una vista o endpoint sin permiso, el sistema bloquea el acceso (HTTP 403) y registra el evento.
  * La navegación es completamente funcional en escritorio y dispositivos móviles.

---

## EP-01: Administración de Empresas y Multiempresa (`RF-001`)

### HU-003: Registro y mantenimiento de empresas clientes
* **Trazabilidad:** `RF-001.01`, `RNF-021` | **Prioridad:** `P0` [MVP]
* **Historia:** **Como** Superadministrador SaaS (`ACT-01`), **quiero** registrar y editar empresas con sus datos fiscales y regionales, **para** habilitar nuevos espacios de trabajo (tenants) en la plataforma.
* **Criterios de aceptación:**
  * El formulario exige razón social, nombre comercial, identificador tributario (único por país), país, dirección, moneda y zona horaria.
  * Al crear la empresa, se genera su identificador único de tenant y su espacio de trabajo aislado.
  * Los formatos de fecha, hora y moneda de la empresa respetan la configuración regional registrada.

### HU-004: Gestión del ciclo de vida de empresas (Activar, Suspender, Desactivar)
* **Trazabilidad:** `RF-001.02` | **Prioridad:** `P0` [MVP]
* **Historia:** **Como** Superadministrador SaaS (`ACT-01`), **quiero** activar, suspender o desactivar empresas, **para** controlar el acceso al servicio según el estado comercial u operativo del cliente.
* **Criterios de aceptación:**
  * Cambiar el estado de una empresa requiere confirmación explícita.
  * Una empresa suspendida o desactivada impide el inicio de sesión y bloquea llamadas a la API de todos sus usuarios.
  * Los datos de una empresa desactivada se conservan íntegros según la política de retención (`RNF-022`).

### HU-005: Aislamiento estricto de datos multiempresa
* **Trazabilidad:** `RF-001.03`, `RNF-004`, `RN-001`, `RN-002` | **Prioridad:** `P0` [MVP]
* **Historia:** **Como** Superadministrador SaaS (`ACT-01`), **quiero** garantizar que todos los datos, archivos y consultas estén aislados por empresa a nivel de backend y base de datos, **para** evitar cualquier fuga de información entre clientes.
* **Criterios de aceptación:**
  * Toda consulta a base de datos y almacenamiento de archivos filtra obligatoriamente por el `empresa_id` derivado de la sesión autenticada.
  * Manipular IDs de registros o parámetros de empresa en peticiones HTTP/API hacia otra organización retorna error de autorización/no encontrado.
  * Existen pruebas automatizadas de seguridad que validan el aislamiento entre dos empresas de prueba.

### HU-006: Configuración de módulos y parámetros generales por empresa
* **Trazabilidad:** `RF-001.04`, `RF-001.05` | **Prioridad:** `P1`
* **Historia:** **Como** Superadministrador SaaS (`ACT-01`) o Administrador empresarial (`ACT-02`), **quiero** habilitar módulos y configurar parámetros generales de la empresa (logo, políticas básicas, prefijos), **para** adaptar la plataforma a las necesidades contratadas.
* **Criterios de aceptación:**
  * Solo el Superadministrador puede habilitar/deshabilitar módulos contratados.
  * El Administrador empresarial puede editar parámetros generales propios de su empresa.
  * Deshabilitar un módulo oculta su acceso en UI y bloquea sus endpoints sin eliminar datos históricos.

### HU-007: Registro de plan contratado y consulta de consumo
* **Trazabilidad:** `RF-001.06`, `RF-001.07` | **Prioridad:** `P1` / `P2`
* **Historia:** **Como** Superadministrador SaaS (`ACT-01`), **quiero** registrar el plan, vigencia y estado de suscripción de cada empresa y consultar su consumo de usuarios y almacenamiento, **para** gestionar la relación comercial y el uso de recursos.
* **Criterios de aceptación:**
  * Se visualiza plan asignado, fecha de inicio, fecha de vencimiento y estado (Activa, Por vencer, Vencida, Suspendida).
  * (`P2`) Se muestra el conteo actual de usuarios activos y espacio ocupado en almacenamiento frente a los límites del plan.

---

## EP-02: Usuarios, Roles y Permisos (`RF-002`)

### HU-008: Administración e invitación de usuarios empresariales
* **Trazabilidad:** `RF-002.01`, `RF-002.02` | **Prioridad:** `P0` [MVP]
* **Historia:** **Como** Administrador empresarial (`ACT-02`), **quiero** crear, editar, invitar por correo, activar y desactivar usuarios dentro de mi empresa, **para** gestionar quién tiene acceso a la plataforma.
* **Criterios de aceptación:**
  * Al invitar un usuario por correo, el sistema envía un enlace seguro con expiración para que defina su contraseña.
  * El correo electrónico debe ser único dentro del contexto permitido.
  * Desactivar un usuario impide su acceso inmediato sin borrar su historial en solicitudes o auditoría.

### HU-009: Gestión de roles y matriz de permisos granulares
* **Trazabilidad:** `RF-002.03`, `RF-002.04`, `RF-002.06`, `RNF-003` | **Prioridad:** `P0` [MVP]
* **Historia:** **Como** Administrador empresarial (`ACT-02`), **quiero** crear roles con permisos granulares (consulta, creación, edición, aprobación, eliminación) por módulo y alcance (empresa/área), y asignar uno o varios roles a cada usuario, **para** aplicar el principio de mínimo privilegio.
* **Criterios de aceptación:**
  * Un usuario puede tener múltiples roles; sus permisos efectivos resultan de la unión de sus roles.
  * Los permisos permiten restringir la visibilidad de registros a: "Solo propios", "De su área" o "Toda la empresa".
  * Los cambios en roles se reflejan en el backend de forma inmediata.

### HU-010: Bloqueo de sesiones y revocación de accesos
* **Trazabilidad:** `RF-002.07`, `RNF-007` | **Prioridad:** `P0` [MVP]
* **Historia:** **Como** Administrador empresarial (`ACT-02`), **quiero** bloquear sesiones activas y revocar accesos de un usuario de forma inmediata, **para** responder ante incidentes de seguridad o bajas de personal.
* **Criterios de aceptación:**
  * Al ejecutar "Revocar sesiones", todos los tokens activos del usuario quedan invalidados.
  * La siguiente petición del usuario bloqueado es rechazada y redirigida al login.
  * La acción queda registrada en auditoría.

### HU-011: Asociación de usuarios a estructura organizacional e historial de actividad
* **Trazabilidad:** `RF-002.05`, `RF-002.08` | **Prioridad:** `P1`
* **Historia:** **Como** Administrador empresarial (`ACT-02`), **quiero** asociar usuarios a áreas, departamentos y cargos, y consultar su historial de actividad, **para** mantener el contexto organizacional y supervisar el uso del sistema.
* **Criterios de aceptación:**
  * El perfil del usuario permite asignar área, departamento y cargo vigentes.
  * Los usuarios con permiso de consulta pueden ver el log cronológico de acciones realizadas por un usuario específico, filtrable por fecha.

---

## EP-03: Estructura Organizacional (`RF-003`)

### HU-012: Gestión de áreas, departamentos, cargos y jerarquías
* **Trazabilidad:** `RF-003.01`, `RF-003.02`, `RF-003.03` | **Prioridad:** `P1` (Básico en `MVP`)
* **Historia:** **Como** Administrador empresarial (`ACT-02`), **quiero** registrar áreas, departamentos, cargos, sus relaciones jerárquicas y sus responsables/jefaturas, **para** modelar el organigrama de la empresa.
* **Criterios de aceptación:**
  * Se pueden crear áreas padre e hijas (evitando ciclos jerárquicos).
  * Cada área permite asignar un usuario como Jefe/Responsable de área.
  * No se puede eliminar un área que tenga usuarios o registros activos asociados (se debe desactivar o reasignar).

### HU-013: Resolución dinámica de aprobadores mediante la estructura organizacional
* **Trazabilidad:** `RF-003.04`, `RN-006` | **Prioridad:** `P1`
* **Historia:** **Como** Administrador empresarial (`ACT-02`), **quiero** que el motor de flujos utilice la estructura organizacional para determinar automáticamente al jefe de área o superior jerárquico, **para** evitar configurar aprobadores fijos por cada colaborador.
* **Criterios de aceptación:**
  * Al configurar una etapa de aprobación, se puede elegir "Jefe del área del solicitante" o "Jefe del área superior".
  * Si un área no tiene jefe asignado al momento de enviar una solicitud, el sistema escala al responsable superior o alerta al administrador según configuración.

---

## EP-04: Dashboard Ejecutivo (`RF-004`)

### HU-014: Dashboard personalizado por rol con resumen de solicitudes
* **Trazabilidad:** `RF-004.01`, `RF-004.02`, `RN-010` | **Prioridad:** `P0` [MVP]
* **Historia:** **Como** Gerente general (`ACT-03`), Jefe de área (`ACT-04`) o Colaborador (`ACT-06`), **quiero** visualizar un dashboard adaptado a mi rol que muestre el conteo de solicitudes pendientes, aprobadas, rechazadas y vencidas, **para** conocer el estado operativo de un vistazo.
* **Criterios de aceptación:**
  * Los números mostrados se calculan estrictamente sobre los registros que el usuario tiene permiso de ver (`RN-010`).
  * Se muestran tarjetas resumen diferenciadas por estado (Pendientes, Aprobadas, Rechazadas, Vencidas).
  * Los datos del dashboard coinciden exactamente con los listados operativos.

### HU-015: Indicadores de gastos, presupuesto, compras e inventario en el dashboard
* **Trazabilidad:** `RF-004.03`, `RF-004.04` | **Prioridad:** `P1`
* **Historia:** **Como** Gerente general (`ACT-03`) o Responsable financiero (`ACT-09`), **quiero** ver widgets de ejecución de gastos vs. presupuesto, compras e inventario cuando dichos módulos estén habilitados, **para** monitorear la salud financiera y operativa.
* **Criterios de aceptación:**
  * Los widgets solo aparecen si el módulo correspondiente está activo para la empresa y el usuario tiene permiso de lectura.
  * Se muestran gráficos claros de ejecución presupuestaria y alertas de stock mínimo/órdenes pendientes.

### HU-016: Filtros, navegación (drill-down) y marca de actualización en dashboard
* **Trazabilidad:** `RF-004.05`, `RF-004.06`, `RF-004.07` | **Prioridad:** `P1`
* **Historia:** **Como** Gerente general (`ACT-03`) o Jefe de área (`ACT-04`), **quiero** filtrar los indicadores por periodo, área y estado, hacer clic en un indicador para ver sus registros de detalle y conocer la hora de última actualización, **para** analizar desviaciones con datos oportunos.
* **Criterios de aceptación:**
  * Al aplicar filtros (periodo, área, estado), todos los widgets del dashboard se recalculan.
  * Hacer clic en una métrica redirige al listado correspondiente con los mismos filtros preaplicados.
  * El dashboard muestra visiblemente la fecha y hora de la última actualización de datos y un botón para refrescar.

---

## EP-05: Solicitudes y Aprobaciones (`RF-005`)

### HU-017: Configuración de tipos de solicitud y formularios dinámicos
* **Trazabilidad:** `RF-005.02` | **Prioridad:** `P0` [MVP]
* **Historia:** **Como** Administrador empresarial (`ACT-02`), **quiero** definir tipos de solicitud con sus campos obligatorios/opcionales y requisitos de documentos adjuntos, **para** estandarizar las peticiones administrativas de la empresa.
* **Criterios de aceptación:**
  * Se pueden crear tipos de solicitud (ej. Requerimiento administrativo, Solicitud de compra, Permiso) con campos configurables (texto, número, fecha, lista desplegable, monto).
  * Se puede marcar qué campos y adjuntos son obligatorios antes del envío.

### HU-018: Registro, guardado en borrador y envío de solicitudes
* **Trazabilidad:** `RF-005.01`, `RF-005.03`, `RN-003` | **Prioridad:** `P0` [MVP]
* **Historia:** **Como** Colaborador (`ACT-06`), **quiero** completar un formulario de solicitud, guardarlo como borrador o enviarlo a revisión, **para** iniciar formalmente mi requerimiento con un código único de seguimiento.
* **Criterios de aceptación:**
  * El usuario puede guardar una solicitud en estado `Borrador` y editarla posteriormente.
  * Al enviar, el sistema valida todos los campos obligatorios y adjuntos requeridos, asigna un código único correlativo (ej. `SOL-2026-0001`) y cambia el estado a `Enviada` / `En revisión`.

### HU-019: Configuración de flujos de aprobación multinivel y reglas de enrutamiento
* **Trazabilidad:** `RF-005.04`, `RF-005.05`, `RN-006` | **Prioridad:** `P0` [MVP] / `P1` (Reglas avanzadas)
* **Historia:** **Como** Administrador empresarial (`ACT-02`), **quiero** configurar flujos de aprobación de uno o varios niveles con reglas basadas en tipo de solicitud, área o monto, **para** asegurar que cada petición pase por los responsables correctos.
* **Criterios de aceptación:**
  * (`P0`) Permite definir flujos secuenciales de 1 o 2 niveles con aprobadores por rol o usuario.
  * (`P1`) Permite añadir condiciones por rango de monto, área o tipo de solicitud para determinar la ruta.
  * Una solicitud no puede enviarse si no existe un flujo de aprobación activo para su tipo.

### HU-020: Atención de solicitudes (Aprobar, Rechazar, Observar y Subsanar)
* **Trazabilidad:** `RF-005.06`, `RF-005.07`, `RF-005.09`, `RF-005.11`, `RN-004`, `RN-005` | **Prioridad:** `P0` [MVP] / `P1` (Subsanación)
* **Historia:** **Como** Jefe de área (`ACT-04`) o Aprobador autorizado, **quiero** aprobar, rechazar u observar una solicitud registrando comentarios, **para** dar continuidad o retroalimentación oportuna al proceso.
* **Criterios de aceptación:**
  * Solo el aprobador asignado a la etapa actual (con permiso vigente) puede ejecutar acciones; el backend bloquea cualquier intento no autorizado (`RF-005.11`).
  * Rechazar u observar exige obligatoriamente un comentario justificativo.
  * Si se aprueba y existen más niveles, avanza a la siguiente etapa; si es el último nivel, pasa a estado `Aprobada`.
  * (`P1`) Si se marca como `Observada`, el solicitante puede editar la solicitud y reenviarla para subsanación, retomando el flujo.
  * Cada decisión guarda usuario, fecha/hora, estado y comentario de forma inmutable.

### HU-021: Consulta de estado, historial y trazabilidad de solicitudes
* **Trazabilidad:** `RF-005.08`, `RF-005.09` | **Prioridad:** `P0` [MVP]
* **Historia:** **Como** Colaborador (`ACT-06`), **quiero** consultar el estado actual y la línea de tiempo de mis solicitudes, **para** saber en qué etapa se encuentran y qué decisiones se han tomado.
* **Criterios de aceptación:**
  * El solicitante ve una línea de tiempo con todas las etapas: creación, envío, aprobaciones, observaciones, rechazos y cierre, indicando fecha y responsable.
  * Permite cancelar una solicitud si aún se encuentra en estado `Borrador` o `Observada` (según configuración).

### HU-022: Plazos y alertas de vencimiento de aprobaciones (SLA)
* **Trazabilidad:** `RF-005.10` | **Prioridad:** `P1`
* **Historia:** **Como** Administrador empresarial (`ACT-02`), **quiero** configurar plazos máximos de atención por etapa de aprobación y alertas de vencimiento, **para** evitar cuellos de botella en los procesos.
* **Criterios de aceptación:**
  * Cada etapa del flujo permite definir un SLA en horas o días hábiles.
  * Cuando una solicitud supera el plazo, se marca visualmente como `Vencida` y dispara una notificación al aprobador (y opcionalmente a su superior).

---

## EP-06: Compras y Proveedores (`RF-006`)

### HU-023: Catálogo y mantenimiento de proveedores
* **Trazabilidad:** `RF-006.01` | **Prioridad:** `P1`
* **Historia:** **Como** Responsable de compras (`ACT-07`), **quiero** registrar, editar y desactivar proveedores con sus datos fiscales, contacto y condiciones comerciales, **para** mantener un directorio centralizado y confiable.
* **Criterios de aceptación:**
  * Permite registrar razón social, identificador tributario, rubro, datos de contacto, cuenta/condiciones de pago y estado.
  * Valida que no se duplique el identificador tributario dentro de la misma empresa.

### HU-024: Registro de solicitudes de compra
* **Trazabilidad:** `RF-006.02`, `RF-006.03`, `RF-006.09` | **Prioridad:** `P1`
* **Historia:** **Como** Colaborador (`ACT-06`) o Analista administrativo (`ACT-05`), **quiero** registrar solicitudes de compra especificando área, centro de costo, detalle de productos/servicios, cantidades, justificación y adjuntos, **para** gestionar adquisiciones de forma controlada.
* **Criterios de aceptación:**
  * Permite agregar múltiples líneas de ítems (descripción, cantidad, unidad, precio estimado).
  * La solicitud de compra se integra con el motor de aprobaciones (`EP-05`).
  * Permite adjuntar especificaciones técnicas o cotizaciones referenciales.

### HU-025: Generación de órdenes de compra (OC) desde solicitudes aprobadas
* **Trazabilidad:** `RF-006.06`, `RF-006.09` | **Prioridad:** `P1`
* **Historia:** **Como** Responsable de compras (`ACT-07`), **quiero** generar órdenes de compra a partir de solicitudes de compra aprobadas asociando un proveedor, **para** formalizar el pedido y mantener trazabilidad.
* **Criterios de aceptación:**
  * Solo se pueden generar OC a partir de solicitudes en estado `Aprobada`.
  * La OC genera un código único, hereda los ítems aprobados, calcula subtotales/totales y permite adjuntar documentos y comprobantes.
  * Permite exportar la OC en formato imprimible/PDF.

### HU-026: Gestión y comparación de cotizaciones de proveedores
* **Trazabilidad:** `RF-006.04`, `RF-006.05` | **Prioridad:** `P2`
* **Historia:** **Como** Responsable de compras (`ACT-07`), **quiero** registrar múltiples cotizaciones de proveedores para una misma solicitud y compararlas en un cuadro comparativo por precio, plazo y condiciones, **para** seleccionar la mejor oferta de forma transparente.
* **Criterios de aceptación:**
  * Se pueden registrar al menos 2 o más cotizaciones vinculadas a una solicitud de compra, con sus archivos adjuntos.
  * La vista comparativa resalta el menor precio y menor plazo de entrega, permitiendo marcar la cotización ganadora para generar la OC.

### HU-027: Recepción de compras e historial por proveedor
* **Trazabilidad:** `RF-006.07`, `RF-006.08` | **Prioridad:** `P2`
* **Historia:** **Como** Responsable de compras (`ACT-07`) o Responsable de almacén (`ACT-08`), **quiero** registrar recepciones parciales o completas de una orden de compra y consultar el historial de compras por proveedor, área y periodo, **para** verificar el cumplimiento de entregas.
* **Criterios de aceptación:**
  * Permite registrar cantidades recibidas por ítem, actualizando el estado de la OC a `Recibida Parcial` o `Recibida Completa`.
  * El historial permite filtrar compras por proveedor, área y rango de fechas, mostrando montos totales.

---

## EP-07: Inventarios y Activos (`RF-007`)

### HU-028: Gestión de almacenes, ubicaciones y catálogo de productos
* **Trazabilidad:** `RF-007.01`, `RF-007.02`, `RF-007.05` | **Prioridad:** `P2`
* **Historia:** **Como** Responsable de almacén (`ACT-08`), **quiero** registrar almacenes, ubicaciones y un catálogo de productos con niveles de stock mínimo y máximo, **para** estructurar el control de existencias.
* **Criterios de aceptación:**
  * Permite crear almacenes con código, nombre y ubicaciones internas.
  * El catálogo de productos incluye SKU/código único, nombre, categoría, unidad de medida, stock mínimo y stock máximo.

### HU-029: Registro de movimientos de inventario, cálculo de stock y alertas
* **Trazabilidad:** `RF-007.03`, `RF-007.04`, `RF-007.06`, `RF-007.09` | **Prioridad:** `P2`
* **Historia:** **Como** Responsable de almacén (`ACT-08`), **quiero** registrar entradas, salidas, transferencias y ajustes de inventario para que el sistema calcule existencias automáticamente y genere alertas de stock mínimo, **para** evitar quiebres de stock y mantener trazabilidad.
* **Criterios de aceptación:**
  * Cada movimiento requiere tipo, almacén(es), producto, cantidad, motivo y responsable.
  * El stock actual se recalcula transaccionalmente; no se permiten salidas que dejen stock negativo.
  * Cuando el stock cae igual o por debajo del mínimo configurado, se dispara una alerta en el centro de notificaciones.
  * Existe una vista de Kardex/trazabilidad por producto y almacén.

### HU-030: Registro, asignación y mantenimiento de activos
* **Trazabilidad:** `RF-007.07`, `RF-007.08`, `RF-007.09` | **Prioridad:** `P2`
* **Historia:** **Como** Responsable de almacén (`ACT-08`), **quiero** registrar activos fijos con su código, ubicación y responsable asignado, así como sus mantenimientos y cambios de asignación, **para** controlar el patrimonio operativo de la empresa.
* **Criterios de aceptación:**
  * Cada activo tiene código único, descripción, serie, estado (Disponible, Asignado, En mantenimiento, Dado de baja), ubicación y usuario responsable.
  * Cada cambio de responsable o registro de mantenimiento (preventivo/correctivo) queda en el historial del activo con fecha y usuario que realizó la acción.

---

## EP-08: Gastos, Rendiciones y Presupuestos (`RF-008`)

### HU-031: Registro de categorías y operaciones de gastos administrativos
* **Trazabilidad:** `RF-008.01`, `RF-008.02`, `RF-008.03`, `RF-008.08` | **Prioridad:** `P1`
* **Historia:** **Como** Responsable financiero (`ACT-09`) o Analista administrativo (`ACT-05`), **quiero** configurar categorías de gasto y registrar gastos con fecha, importe, moneda, área, centro de costo y comprobantes adjuntos, **para** mantener el control administrativo de los egresos.
* **Criterios de aceptación:**
  * Permite administrar el catálogo de categorías y tipos de gasto.
  * El registro de gasto valida importe $> 0$, fecha, moneda, área y permite adjuntar comprobantes de sustento.
  * Toda modificación o aprobación de un gasto conserva su historial de cambios.

### HU-032: Rendiciones de gastos de colaboradores
* **Trazabilidad:** `RF-008.04`, `RF-008.03` | **Prioridad:** `P2`
* **Historia:** **Como** Colaborador (`ACT-06`), **quiero** registrar rendiciones de gastos agrupando múltiples comprobantes y enviarlas a aprobación, **para** sustentar viáticos o gastos operativos realizados.
* **Criterios de aceptación:**
  * Una rendición agrupa uno o más ítems de gasto con sus respectivos comprobantes adjuntos y calcula el monto total rendido.
  * Sigue el flujo de aprobación configurado (`EP-05`) y, al aprobarse, impacta el control de gastos del área/centro de costo.

### HU-033: Configuración de presupuestos, control de ejecución y alertas de desviación
* **Trazabilidad:** `RF-008.05`, `RF-008.06`, `RF-008.07` | **Prioridad:** `P2`
* **Historia:** **Como** Responsable financiero (`ACT-09`), **quiero** configurar presupuestos por periodo, área y categoría, comparar el gasto ejecutado vs. lo aprobado y recibir alertas por umbrales de desviación, **para** prevenir sobregiros presupuestarios.
* **Criterios de aceptación:**
  * Permite definir montos presupuestados por año/mes, área y categoría de gasto.
  * Muestra porcentaje de ejecución, saldo disponible y desviación.
  * Permite configurar umbrales (ej. 80%, 100%) que disparan alertas automáticas al Responsable financiero y Jefe de área.

---

## EP-09: Gestión Documental (`RF-009`)

### HU-034: Carga, asociación, clasificación y descarga segura de documentos
* **Trazabilidad:** `RF-009.01`, `RF-009.02`, `RF-009.03`, `RF-009.04`, `RF-009.07`, `RF-009.08`, `RN-008` | **Prioridad:** `P0` [MVP - Adjuntos y seguridad] / `P1` [Repositorio]
* **Historia:** **Como** Usuario autorizado, **quiero** cargar documentos, clasificarlos por categorías/etiquetas, asociarlos a registros operativos y descargarlos según mis permisos, **para** centralizar la evidencia documental de forma segura.
* **Criterios de aceptación:**
  * (`P0`) El sistema valida tipo de archivo permitido y tamaño máximo; almacena los archivos de forma privada (sin URLs públicas permanentes).
  * (`P0`) Los documentos sensibles o adjuntos a un registro heredan los permisos de acceso del registro asociado (`RN-008`).
  * (`P1`) Se conservan metadatos de autor, fecha de carga, versión y trazabilidad de descargas/eliminaciones.
  * (`P1`) Permite buscar y filtrar documentos por categoría, etiqueta y entidad asociada.

### HU-035: Control de fechas de vencimiento documental y alertas
* **Trazabilidad:** `RF-009.05`, `RF-009.06` | **Prioridad:** `P2`
* **Historia:** **Como** Analista administrativo (`ACT-05`), **quiero** registrar fechas de vencimiento en documentos (contratos, pólizas, licencias) y recibir alertas previas, **para** renovarlos oportunamente.
* **Criterios de aceptación:**
  * Al cargar o editar un documento, se puede indicar una fecha de vencimiento y días de anticipación para alerta.
  * El sistema notifica a los responsables configurados cuando el documento está próximo a vencer o vencido.

---

## EP-10: Tareas y Actividades (`RF-010`)

### HU-036: Creación, asignación y seguimiento de tareas
* **Trazabilidad:** `RF-010.01`, `RF-010.02`, `RF-010.03`, `RF-010.04`, `RF-010.05` | **Prioridad:** `P1`
* **Historia:** **Como** Jefe de área (`ACT-04`) o Analista administrativo (`ACT-05`), **quiero** crear tareas con descripción, prioridad, responsable y fecha límite, asociarlas a solicitudes y actualizar su estado con comentarios, **para** coordinar el trabajo operativo del equipo.
* **Criterios de aceptación:**
  * Permite asignar tareas a un usuario específico o a un área.
  * Permite cambiar estado (Pendiente, En progreso, Completada, Cancelada) y registrar comentarios de avance.
  * El usuario puede ver vistas filtradas de sus tareas pendientes, vencidas y completadas, así como acceder a la solicitud vinculada.

### HU-037: Notificaciones de asignación y vencimiento de tareas
* **Trazabilidad:** `RF-010.06` | **Prioridad:** `P2`
* **Historia:** **Como** Colaborador (`ACT-06`), **quiero** recibir notificaciones cuando se me asigne una tarea o esté próxima a vencer, **para** cumplir con mis entregas a tiempo.
* **Criterios de aceptación:**
  * Al asignar una tarea, el responsable recibe una notificación interna (y por correo según preferencias).
  * Se envían recordatorios automáticos antes de la fecha límite y al vencer la tarea.

---

## EP-11: Automatización de Procesos (`RF-011`)

### HU-038: Configuración de reglas de automatización (Eventos, Condiciones y Acciones)
* **Trazabilidad:** `RF-011.01`, `RF-011.02`, `RF-011.03`, `RF-011.04`, `RF-011.06` | **Prioridad:** `P2`
* **Historia:** **Como** Administrador empresarial (`ACT-02`), **quiero** crear, activar y desactivar reglas de automatización basadas en eventos (creación/actualización de registros), condiciones y acciones (notificaciones, asignaciones), **para** eliminar tareas manuales repetitivas.
* **Criterios de aceptación:**
  * Permite definir un disparador (ej. "Al aprobar solicitud de compra"), condiciones (ej. "Monto > 5000") y acciones (ej. "Crear tarea para compras", "Enviar correo").
  * El administrador puede activar o desactivar una regla sin eliminar su configuración.

### HU-039: Monitoreo, trazabilidad y control de reintentos de automatizaciones
* **Trazabilidad:** `RF-011.05`, `RF-011.07`, `RN-011` | **Prioridad:** `P2`
* **Historia:** **Como** Administrador empresarial (`ACT-02`), **quiero** consultar el historial de ejecuciones exitosas y fallidas de las reglas de automatización con control de reintentos y prevención de duplicados, **para** asegurar la confiabilidad de los procesos automáticos.
* **Criterios de aceptación:**
  * Cada ejecución registra regla, evento disparador, fecha/hora, estado (Éxito/Error) y detalle del error si aplica.
  * El motor implementa idempotencia para evitar ejecuciones duplicadas ante el mismo evento y gestiona reintentos controlados en caso de fallos transitorios.

---

## EP-12: Notificaciones (`RF-012`)

### HU-040: Centro interno de notificaciones y gestión de lectura
* **Trazabilidad:** `RF-012.01`, `RF-012.04`, `RN-009` | **Prioridad:** `P0` [MVP] / `P1`
* **Historia:** **Como** Usuario de la plataforma, **quiero** contar con un centro de notificaciones en el encabezado donde pueda ver alertas relevantes y marcarlas como leídas, **para** mantenerme informado de acciones pendientes.
* **Criterios de aceptación:**
  * Muestra un indicador numérico con la cantidad de notificaciones no leídas.
  * Permite marcar una notificación individual o todas como leídas.
  * Hacer clic en una notificación navega al registro asociado solo si el usuario mantiene permisos vigentes sobre dicho registro (`RN-009`).

### HU-041: Notificaciones por correo electrónico, preferencias y registro de envíos
* **Trazabilidad:** `RF-012.02`, `RF-012.03`, `RF-012.05`, `RF-012.06` | **Prioridad:** `P1` (Correo en `MVP`) / `P2` (Recordatorios y log)
* **Historia:** **Como** Usuario de la plataforma, **quiero** recibir notificaciones por correo electrónico sobre eventos críticos según mi rol y preferencias, **para** enterarme de aprobaciones o alertas incluso cuando no estoy conectado.
* **Criterios de aceptación:**
  * Los eventos críticos (ej. nueva solicitud por aprobar, solicitud aprobada/rechazada) envían correo electrónico sin exponer datos sensibles si no corresponde.
  * El usuario puede configurar sus preferencias de notificación por tipo de evento.
  * (`P2`) El sistema registra el estado de envío de cada correo (Enviado/Fallido) y permite configurar recordatorios periódicos.

---

## EP-13: Reportes y Analítica (`RF-013`)

### HU-042: Reportes operativos por módulo con filtros y exportación básica
* **Trazabilidad:** `RF-013.01`, `RF-013.02`, `RF-013.03`, `RF-013.07` | **Prioridad:** `P0` [Autorización/Básico MVP] / `P1`
* **Historia:** **Como** Jefe de área (`ACT-04`) o Analista administrativo (`ACT-05`), **quiero** generar reportes por módulo filtrables por periodo, área, responsable y estado, y exportarlos a Excel/CSV, **para** analizar la gestión y compartir información.
* **Criterios de aceptación:**
  * Los datos del reporte aplican estrictamente las mismas reglas de autorización y aislamiento multiempresa que los módulos operativos (`RF-013.07`).
  * Permite exportar el resultado filtrado a formato `.xlsx` y `.csv`.

### HU-043: Indicadores de tiempos de aprobación, tendencias y exportación a PDF
* **Trazabilidad:** `RF-013.04`, `RF-013.05`, `RF-013.06` | **Prioridad:** `P1` / `P2`
* **Historia:** **Como** Gerente general (`ACT-03`), **quiero** consultar indicadores de tiempos promedio de aprobación, cumplimiento de SLA, tendencias históricas y exportar reportes ejecutivos a PDF, **para** evaluar la eficiencia organizacional.
* **Criterios de aceptación:**
  * (`P1`) Calcula tiempo promedio de aprobación por tipo de solicitud, área y aprobador, así como % de cumplimiento dentro de SLA.
  * (`P2`) Muestra gráficos de evolución histórica por mes/trimestre y permite exportar el reporte ejecutivo en formato `.pdf`.

---

## EP-14: Asistente de Inteligencia Artificial (`RF-014`)

### HU-044: Consultas conversacionales con IA respetando permisos y fuentes
* **Trazabilidad:** `RF-014.01`, `RF-014.02`, `RF-014.03`, `RF-014.06`, `RN-012` | **Prioridad:** `P0` [Controles de seguridad] / `P3` [Funcionalidad]
* **Historia:** **Como** Usuario autorizado, **quiero** realizar preguntas en lenguaje natural a un asistente de IA sobre la información de mi empresa a la que tengo acceso, **para** obtener respuestas rápidas fundamentadas en datos reales.
* **Criterios de aceptación:**
  * El contexto recuperado para el LLM filtra obligatoriamente por `empresa_id` y los permisos exactos del usuario consultante (`RF-014.02`).
  * Las respuestas citan los registros o documentos fuente utilizados y declaran explícitamente cuando no existe información suficiente (`RF-014.03`).
  * El asistente tiene prohibido aprobar, rechazar o ejecutar operaciones transaccionales por iniciativa propia (`RF-014.06`, `RN-012`).

### HU-045: Resúmenes automáticos, detección de anomalías y auditoría de IA
* **Trazabilidad:** `RF-014.04`, `RF-014.05`, `RF-014.07` | **Prioridad:** `P2` [Auditoría] / `P3` [Funcionalidad]
* **Historia:** **Como** Gerente general (`ACT-03`) o Auditor (`ACT-10`), **quiero** que el asistente resuma solicitudes/documentos extensos, señale tendencias o anomalías para revisión humana y registre las interacciones, **para** agilizar el análisis manteniendo el cumplimiento.
* **Criterios de aceptación:**
  * Permite solicitar un resumen de un documento o historial de solicitud autorizado.
  * Señala posibles anomalías (ej. gastos atípicos) como alertas informativas para validación humana.
  * Cada interacción (usuario, fecha, consulta, documentos consultados) queda registrada en el log de auditoría de IA.

---

## EP-15: Auditoría y Trazabilidad (`RF-015`)

### HU-046: Registro inmutable de eventos de auditoría y accesos denegados
* **Trazabilidad:** `RF-015.01`, `RF-015.02`, `RF-015.03`, `RF-015.04`, `RF-015.06`, `RN-007` | **Prioridad:** `P0` [MVP] / `P1` (Valores previos/nuevos y accesos denegados)
* **Historia:** **Como** Auditor (`ACT-10`), **quiero** que el sistema registre automáticamente e inmutablemente todas las operaciones críticas (creación, modificación, eliminación, aprobación y accesos denegados), **para** garantizar la trazabilidad y el cumplimiento normativo.
* **Criterios de aceptación:**
  * Cada registro de auditoría guarda: `empresa_id`, usuario, fecha/hora UTC, acción, entidad, ID de registro, resultado e IP/contexto.
  * (`P1`) Para modificaciones relevantes, guarda un snapshot JSON con valores anteriores y nuevos.
  * Ningún usuario de negocio (incluido el Administrador empresarial) puede editar o eliminar registros de auditoría.

### HU-047: Consulta y filtrado de registros de auditoría
* **Trazabilidad:** `RF-015.05` | **Prioridad:** `P1`
* **Historia:** **Como** Auditor (`ACT-10`) o Administrador empresarial (`ACT-02`), **quiero** consultar, filtrar y exportar la bitácora de auditoría de mi empresa, **para** investigar incidentes y atender revisiones internas o externas.
* **Criterios de aceptación:**
  * Permite filtrar por rango de fechas, usuario, módulo/entidad, tipo de acción y resultado.
  * Solo usuarios con rol/permiso explícito de auditoría pueden acceder a esta vista.

---

## EP-16: Integraciones (`RF-016`)

### HU-048: Gestión segura de credenciales y API documentada con límites de consumo
* **Trazabilidad:** `RF-016.01`, `RF-016.04`, `RF-016.05`, `RF-016.06`, `RNF-006`, `RNF-020` | **Prioridad:** `P0` [Seguridad credenciales] / `P1` [Límites] / `P2` [API pública]
* **Historia:** **Como** Administrador empresarial (`ACT-02`), **quiero** gestionar llaves/credenciales de integración de forma segura y consumir una API documentada con control de límites y registro de errores, **para** conectar NEXUS con otros sistemas corporativos.
* **Criterios de aceptación:**
  * Los secretos y API keys se almacenan cifrados mediante un gestor seguro de secretos y nunca se muestran nuevamente en texto plano tras su creación.
  * La API cuenta con documentación OpenAPI/Swagger versionada y aplica `rate limiting` y validación de permisos por empresa.
  * Se registra un log de peticiones y errores de integración consultable por el administrador.

### HU-049: Conectores con Microsoft 365, Google Workspace y n8n
* **Trazabilidad:** `RF-016.02`, `RF-016.03` | **Prioridad:** `P2`
* **Historia:** **Como** Administrador empresarial (`ACT-02`), **quiero** configurar integraciones con Microsoft 365, Google Workspace y webhooks para n8n, **para** sincronizar correos, calendarios o flujos externos con la plataforma.
* **Criterios de aceptación:**
  * Permite autenticar vía OAuth 2.0 con Microsoft 365 o Google Workspace.
  * Permite configurar webhooks salientes firmados para disparar flujos en n8n ante eventos de negocio.

---

## EP-17: Administración SaaS y Suscripciones (`RF-017`)

### HU-050: Administración de planes comerciales, límites y suscripciones
* **Trazabilidad:** `RF-017.01`, `RF-017.02`, `RF-017.03`, `RF-017.05` | **Prioridad:** `P2`
* **Historia:** **Como** Superadministrador SaaS (`ACT-01`), **quiero** crear planes comerciales con límites de usuarios, almacenamiento y módulos, y gestionar altas, renovaciones, suspensiones y cancelaciones, **para** operar el modelo de negocio SaaS.
* **Criterios de aceptación:**
  * Al alcanzar el límite de usuarios o almacenamiento del plan, el sistema impide crear nuevos recursos mostrando un aviso de mejora de plan, sin corromper ni eliminar datos existentes (`RF-017.05`).
  * Soporta cambios de plan (upgrade/downgrade) con trazabilidad.

### HU-051: Portal de plan y consumo para la empresa e integración con pasarela de pagos
* **Trazabilidad:** `RF-017.04`, `RF-017.06` | **Prioridad:** `P2` / `P3` (Pasarela)
* **Historia:** **Como** Administrador empresarial (`ACT-02`), **quiero** visualizar el plan contratado, el consumo actual de mi empresa y gestionar el pago de mi suscripción, **para** mantener el servicio activo sin interrupciones.
* **Criterios de aceptación:**
  * (`P2`) Muestra una pantalla de "Mi Plan" con barras de consumo (usuarios activos vs. límite, almacenamiento usado vs. límite) y fecha de renovación.
  * (`P3`) Permite registrar un método de pago y procesar cobros recurrentes mediante una pasarela de pagos integrada.

---

## 2. Resumen de Distribución para Planificación de Sprints (Roadmap Sugerido)

| Fase | Historias de Usuario Incluidas | Objetivo de Entrega |
| :--- | :--- | :--- |
| **Fase 1: MVP (`P0`)** | `HU-001` a `HU-005`, `HU-008` a `HU-010`, `HU-012` (básico), `HU-014`, `HU-017` a `HU-021`, `HU-034` (adjuntos), `HU-040`, `HU-041` (correo), `HU-042` (básico), `HU-046` | Plataforma multiempresa segura con solicitudes, aprobaciones de 1-2 niveles, adjuntos, dashboard, notificaciones y auditoría crítica. |
| **Fase 2: Versión Comercial (`P1`)** | `HU-006`, `HU-007`, `HU-011`, `HU-013`, `HU-015`, `HU-016`, `HU-022` a `HU-025`, `HU-031`, `HU-034` (full), `HU-036`, `HU-042` (full), `HU-043` (SLA), `HU-047`, `HU-048` (límites) | Compras y proveedores, gastos administrativos, tareas, repositorio documental, reportes avanzados y estructura organizacional completa. |
| **Fase 3: Expansión (`P2`)** | `HU-026` a `HU-030`, `HU-032`, `HU-033`, `HU-035`, `HU-037` a `HU-039`, `HU-048` (API), `HU-049`, `HU-050`, `HU-051` (portal) | Inventarios y activos, presupuestos y rendiciones, motor de automatización, integraciones (M365/Google/n8n) y gestión SaaS. |
| **Fase 4: Evolución (`P3`)** | `HU-044`, `HU-045`, `HU-051` (pasarela) | Asistente de IA corporativo con permisos y facturación automatizada con pasarela de pagos. |