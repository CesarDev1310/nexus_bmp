# Fase 3 — Estrategia de pruebas basada en riesgos (MVP)

**Base:** `historias_de_usuario_nexus_business_management_platform_v2.4.md` y `fase2_casos_de_prueba.csv`
**Estado:** estrategia propuesta; ningún caso se ha ejecutado.

## 1. Contexto y Restricciones

- **Sistema / Release:** NEXUS Business Management Platform, MVP (R0 + R1, 36 historias).
- **Restricción operativa:** no se indicó un límite de horas. El esfuerzo es una estimación `[SUPUESTO]`.
- **Probabilidad de falla:** aún no hay código ni historial de defectos. Como todo es nuevo, **P se asignó de forma relativa** según complejidad, concurrencia e integraciones. Es un `[SUPUESTO]` que debe recalibrarse al terminar R0 y tras las primeras ejecuciones.
- **Supuestos de esfuerzo:** 0,5 h por caso P1; 0,25 h por caso P2 o P3 (preparar datos, ejecutar y guardar evidencia); 0,5 h de sesión exploratoria por historia P3; más las actividades especiales:

| Historia | Horas extra | Actividad |
|---|---|---|
| HU-076 | 12 | preparar datos y scripts, correr y analizar la carga |
| HU-074 | 8 | restauración completa a un punto en el tiempo |
| HU-086 | 2 | ensayo de pérdida de todas las cuentas |
| TRANSV | 6 | revisión WCAG y recorrido en 4 navegadores |

**No incluido:** automatización, retesting, regresión, gestión de defectos, preparación de entornos ni las sesiones exploratorias de P1 y P2 (se dimensionan en la Fase 4).

## 2. Matriz de Priorización RBT

R = I × P. P1: 16–25; P2: 10–15; P3: 5–9; P4: 1–4. Cada caso hereda la prioridad de su historia, salvo los elevados en 2.1.

| Orden | Historia | I | P | R | Nivel | Casos | Horas | Estrategia QA | Justificación |
|---|---|---|---|---|---|---|---|---|---|
| 1 | HU-013 Resolución de aprobadores por jerarquía | 5 | 5 | 25 | Crítico (P1) | 5 | 2.5 | Exhaustiva: E2E, BVA, negativas, concurrencia, seguridad; automatizar | I: Una aprobación mal enrutada autoriza gasto o acción indebida. P: Escalamiento, jerarquía, bloqueos y concurrencia combinados. |
| 2 | HU-001 Inicio y cierre de sesión | 5 | 4 | 20 | Crítico (P1) | 11 | 5.5 | Exhaustiva: E2E, BVA, negativas, concurrencia, seguridad; automatizar | I: Toma de cuentas; nadie entra si falla. P: Identidad propia: rotación de tokens, bloqueo e inactividad. |
| 3 | HU-005 Aislamiento de datos multiempresa | 5 | 4 | 20 | Crítico (P1) | 6 | 3 | Exhaustiva: E2E, BVA, negativas, concurrencia, seguridad; automatizar | I: Fuga de datos entre empresas. P: RLS y contexto de empresa en cada consulta, archivo, caché y cola. |
| 4 | HU-009 Roles y permisos | 5 | 4 | 20 | Crítico (P1) | 5 | 2.5 | Exhaustiva: E2E, BVA, negativas, concurrencia, seguridad; automatizar | I: Acceso o escritura no autorizados. P: Combinación de roles, alcances y subáreas. |
| 5 | HU-020 Aprobar, rechazar u observar | 5 | 4 | 20 | Crítico (P1) | 6 | 3 | Exhaustiva: E2E, BVA, negativas, concurrencia, seguridad; automatizar | I: Flujo central: decisiones inválidas o duplicadas. P: Autoridad, estados y decisiones simultáneas. |
| 6 | HU-034 Carga y descarga segura de adjuntos | 5 | 4 | 20 | Crítico (P1) | 7 | 3.5 | Exhaustiva: E2E, BVA, negativas, concurrencia, seguridad; automatizar | I: Archivo malicioso o expuesto. P: Antimalware y almacenamiento externos, enlaces temporales. |
| 7 | HU-087 Adjuntos sensibles y acceso de aprobadores | 5 | 4 | 20 | Crítico (P1) | 4 | 2 | Exhaustiva: E2E, BVA, negativas, concurrencia, seguridad; automatizar | I: Exposición de documentos sensibles. P: Reglas de acceso con excepciones y versiones. |
| 8 | HU-018 Borrador y envío de solicitudes | 4 | 4 | 16 | Crítico (P1) | 8 | 4 | Exhaustiva: E2E, BVA, negativas, concurrencia, seguridad; automatizar | I: Solicitudes duplicadas o perdidas. P: Idempotencia, correlativo concurrente y autoguardado. |
| 9 | HU-055 Subsanación de solicitudes observadas | 4 | 4 | 16 | Crítico (P1) | 3 | 1.5 | Exhaustiva: E2E, BVA, negativas, concurrencia, seguridad; automatizar | I: Se aprueba un contenido distinto del revisado. P: Reinicio condicional y versiones de flujo. |
| 10 | HU-052 Recuperación y cambio de contraseña | 5 | 3 | 15 | Alto (P2) | 6 | 1.5 | Principales, alternativos clave y API | I: Toma de cuentas por recuperación. P: Enlaces de un solo uso con expiración. |
| 11 | HU-053 Segundo factor de autenticación | 5 | 3 | 15 | Alto (P2) | 6 | 1.5 | Principales, alternativos clave y API | I: Cuentas privilegiadas sin protección. P: TOTP estándar con casos de recuperación. |
| 12 | HU-074 Respaldos y recuperación | 5 | 3 | 15 | Alto (P2) | 3 | 8.75 | Principales, alternativos clave y API | I: Pérdida irrecuperable de datos. P: Depende de infraestructura y de un ensayo real. |
| 13 | HU-086 Instalación y recuperación del Superadministrador | 5 | 3 | 15 | Alto (P2) | 6 (1 a P1) | 3.75 | Principales, alternativos clave y API | I: Control total de la plataforma. P: Concurrencia en instalación y mínimo de cuentas. |
| 14 | TRANSV Reglas transversales | 5 | 3 | 15 | Alto (P2) | 5 (1 a P1) | 7.5 | Principales, alternativos clave y API | I: Inyección, XSS y sobrescritura afectan a todo. P: Controles repetidos en cada módulo. |
| 15 | HU-004 Activar, suspender y desactivar empresas | 4 | 3 | 12 | Alto (P2) | 3 | 0.75 | Principales, alternativos clave y API | I: Empresa suspendida que sigue operando. P: Revocación de sesiones y pausa de plazos. |
| 16 | HU-008 Gestión e invitación de usuarios | 4 | 3 | 12 | Alto (P2) | 6 (1 a P1) | 1.75 | Principales, alternativos clave y API | I: Accesos que persisten tras una baja. P: Estados de usuario y concurrencia. |
| 17 | HU-010 Revocación de sesiones y bloqueo | 4 | 3 | 12 | Alto (P2) | 3 (1 a P1) | 1 | Principales, alternativos clave y API | I: No se puede contener un incidente. P: Revocación sobre tokens vigentes. |
| 18 | HU-012 Áreas, cargos y jerarquías | 4 | 3 | 12 | Alto (P2) | 5 | 1.25 | Principales, alternativos clave y API | I: Jerarquía errónea desvía aprobaciones. P: Árbol sin ciclos y traslado de etapas. |
| 19 | HU-019 Flujos de aprobación de uno o dos niveles | 4 | 3 | 12 | Alto (P2) | 5 | 1.25 | Principales, alternativos clave y API | I: Solicitudes sin aprobador correcto. P: Validaciones y versionado de flujos. |
| 20 | HU-042 Listado y exportación básica de solicitudes | 4 | 3 | 12 | Alto (P2) | 5 (2 a P1) | 1.75 | Principales, alternativos clave y API | I: Salida masiva de información. P: Filtros por alcance y generación de archivos. |
| 21 | HU-046 Registro de auditoría y accesos denegados | 4 | 3 | 12 | Alto (P2) | 4 (1 a P1) | 1.25 | Principales, alternativos clave y API | I: Sin evidencia ante incidentes o auditorías. P: Escritura atómica en todas las operaciones críticas. |
| 22 | HU-054 Alta del primer Administrador empresarial | 4 | 3 | 12 | Alto (P2) | 3 (1 a P1) | 1 | Principales, alternativos clave y API | I: Empresa sin administrador. P: Invitación con expiración y regla de último administrador. |
| 23 | HU-058 Reasignación de aprobaciones pendientes | 4 | 3 | 12 | Alto (P2) | 3 | 0.75 | Principales, alternativos clave y API | I: Aprobaciones detenidas o mal asignadas. P: Elegibilidad y conservación del plazo. |
| 24 | HU-076 Rendimiento y capacidad | 4 | 3 | 12 | Alto (P2) | 3 | 12.75 | Principales, alternativos clave y API | I: Servicio inutilizable para todos. P: Carga objetivo aún no medida. |
| 25 | HU-022 Plazos y alertas de aprobación | 3 | 4 | 12 | Alto (P2) | 4 | 1 | Principales, alternativos clave y API | I: Atrasos sin aviso. P: Reloj, pausas, reasignaciones y proceso programado. |
| 26 | HU-079 Servicio de envío de correo | 3 | 4 | 12 | Alto (P2) | 3 | 0.75 | Principales, alternativos clave y API | I: Se pierden invitaciones, recuperaciones y avisos. P: Proveedor externo nuevo, reintentos y duplicados. |
| 27 | HU-002 Navegación según módulos y permisos | 3 | 3 | 9 | Medio (P3) | 3 (1 a P1) | 1.5 | Camino feliz y exploratoria de 30 min | I: Usuarios sin acceso a su tarea. P: La seguridad la impone HU-009; aquí es navegación. |
| 28 | HU-017 Tipos de solicitud y formularios | 3 | 3 | 9 | Medio (P3) | 6 | 2 | Camino feliz y exploratoria de 30 min | I: Formularios que impiden enviar. P: Campos dinámicos y versionado. |
| 29 | HU-021 Estado e historial de solicitudes | 3 | 3 | 9 | Medio (P3) | 4 (1 a P1) | 1.75 | Camino feliz y exploratoria de 30 min | I: Seguimiento incompleto. P: Consultas sobre varios eventos. |
| 30 | HU-041 Notificaciones por correo | 3 | 3 | 9 | Medio (P3) | 3 (1 a P1) | 1.5 | Camino feliz y exploratoria de 30 min | I: Usuarios que no se enteran; hay bandeja. P: Reutiliza HU-079. |
| 31 | HU-056 Cancelación de solicitudes | 3 | 3 | 9 | Medio (P3) | 4 (2 a P1) | 2 | Camino feliz y exploratoria de 30 min | I: Solicitud procesada aunque ya no se requiere. P: Transiciones acotadas. |
| 32 | HU-075 Monitoreo y observabilidad | 3 | 3 | 9 | Medio (P3) | 5 (1 a P1) | 2 | Camino feliz y exploratoria de 30 min | I: Fallos que se detectan tarde. P: Herramientas estándar por configurar. |
| 33 | HU-077 Base técnica, integración continua y pruebas | 3 | 3 | 9 | Medio (P3) | 4 | 1.5 | Camino feliz y exploratoria de 30 min | I: Defectos que llegan a producción. P: Configuración conocida de CI y entornos. |
| 34 | HU-003 Registro y mantenimiento de empresas | 3 | 2 | 6 | Medio (P3) | 6 (1 a P1) | 2.25 | Camino feliz y exploratoria de 30 min | I: Alta incorrecta, corregible por soporte. P: CRUD con validaciones de formato. |
| 35 | HU-006 Módulos y parámetros por empresa | 3 | 2 | 6 | Medio (P3) | 5 (1 a P1) | 2 | Camino feliz y exploratoria de 30 min | I: Configuración errónea y reversible. P: Parámetros simples. |
| 36 | HU-014 Dashboard de solicitudes por rol | 2 | 3 | 6 | Medio (P3) | 3 (1 a P1) | 1.5 | Camino feliz y exploratoria de 30 min | I: Cifra errónea; el listado es alternativa. P: Agregaciones simples. |
| 37 | HU-040 Centro de notificaciones | 2 | 3 | 6 | Medio (P3) | 3 (2 a P1) | 1.75 | Camino feliz y exploratoria de 30 min | I: Aviso tardío; el listado es alternativa. P: Consulta periódica. |

### 2.1 Casos elevados a P1

Cubren riesgos graves dentro de historias de menor prioridad. Sus horas se cuentan como P1, aunque en la matriz aparezcan en la fila de su historia.

| Caso | Historia | Título | I | P | R | Motivo |
|---|---|---|---|---|---|---|
| TC-014 | HU-046 | Revertir aprobación si falla la auditoría | 4 | 4 | 16 | Decisión sin evidencia |
| TC-026 | HU-075 | Verificar logs sin datos sensibles | 4 | 4 | 16 | Claves o datos personales expuestos en logs |
| TC-055 | HU-086 | Impedir bajar de dos | 4 | 4 | 16 | Plataforma sin control |
| TC-063 | HU-003 | Restringir moneda y contacto | 4 | 4 | 16 | Cambio de contacto sin autorización |
| TC-066 | HU-054 | Conservar al último administrador | 4 | 4 | 16 | Empresa sin control |
| TC-070 | HU-006 | Restringir cambio de módulos | 4 | 4 | 16 | Cambio de plataforma sin autorización |
| TC-089 | HU-008 | Proteger al último administrador ante concurrencia | 4 | 4 | 16 | Concurrencia que deja a la empresa sin control |
| TC-093 | HU-010 | Impedir autobloqueo y bloqueo del último administrador | 4 | 4 | 16 | Concurrencia que deja a la empresa sin control |
| TC-095 | HU-002 | Denegar URL directa | 4 | 4 | 16 | Acceso a una pantalla sin permiso |
| TC-141 | HU-056 | Cancelar según estado | 4 | 4 | 16 | Un tercero cancela solicitudes ajenas |
| TC-144 | HU-056 | Anular y aprobar a la vez | 4 | 4 | 16 | Estado final contradictorio |
| TC-147 | HU-021 | Filtrar respetando alcance | 5 | 4 | 20 | Exposición de registros ajenos |
| TC-157 | HU-040 | Aparecer en 60 segundos sin extender sesión | 4 | 4 | 16 | El sondeo puede mantener viva la sesión |
| TC-158 | HU-040 | Revalidar permisos | 4 | 4 | 16 | Una notificación antigua puede revelar datos |
| TC-160 | HU-041 | Excluir datos sensibles | 4 | 4 | 16 | El correo sale del control de la plataforma |
| TC-163 | HU-014 | Mostrar vacío y respetar alcance | 4 | 4 | 16 | Cifras o registros de otras áreas |
| TC-168 | HU-042 | Neutralizar fórmulas | 4 | 4 | 16 | Ejecución de fórmulas en el equipo de quien abre el archivo |
| TC-169 | HU-042 | Denegar sin permiso y auditar | 5 | 4 | 20 | Extracción masiva no autorizada |
| TC-171 | TRANSV | Resistir inyección y XSS | 5 | 4 | 20 | Compromiso de datos |

## 3. Distribución del Esfuerzo y Riesgo Residual

| Prioridad | Historias | Casos | Horas | % |
|---|---|---|---|---|
| P1 | 9 | 74 | 37 | 38.7 % |
| P2 | 17 | 65 | 44.25 | 46.3 % |
| P3 | 11 | 35 | 14.25 | 14.9 % |
| P4 | 0 | 0 | 0 | 0.0 % |
| **Total** | **37** | **174** | **95.5** | **100 %** |

(Las historias incluyen el grupo de reglas transversales.)

- **Cobertura P1 + P2:** 81.25 h, 85.1 % del esfuerzo.
- **Referencia de calendario:** 95.5 h equivalen a unos 16 días-persona a 6 h efectivas, para una sola pasada.
- La guía recomienda 65–80 % en P1 + P2. Aquí se supera porque el MVP concentra seguridad, aislamiento y aprobaciones, y no hay historias P4.

### Orden de ejecución

1. **Humo de bloqueo:** inicio de sesión, aislamiento entre empresas y un recorrido crear, enviar y aprobar. Si falla, se detiene.
2. **P1**, empezando por HU-005, HU-001 y HU-009, porque las demás dependen de ellas; luego HU-013, HU-018, HU-020, HU-034, HU-087 y HU-055.
3. **P2**. La restauración (HU-074) y la carga (HU-076) se agendan temprano: corregirlas tarde es costoso.
4. **P3**.

### Si hay que recortar

- **Primer recorte:** diferir los 19 casos P3 negativos y de límite. Quedan 16 caminos felices y las sesiones exploratorias; el total baja a 90.75 h.
- **Casos diferibles:** TC-001, TC-002, TC-003, TC-027, TC-029, TC-030, TC-059, TC-060, TC-061, TC-072, TC-073, TC-074, TC-098, TC-099, TC-100, TC-102, TC-142, TC-156, TC-161.
- **No recortar:** P1, la restauración ni el aislamiento entre empresas.

### Riesgo residual asumido

- Con el plan completo: no se cubren automatización de regresión, pruebas de penetración especializadas, resistencia prolongada ni dispositivos móviles reales más allá de 360 px.
- Con el recorte: validaciones de formularios, formatos de empresa, parámetros, cancelaciones, notificaciones y cifras del dashboard podrían fallar en casos límite.
- Los códigos y valores marcados `[SUPUESTO]` en la Fase 2 pueden cambiar resultados esperados.

## 4. Criterios de Salida (Go / No-Go)

**GO**, solo si se cumple todo:
- 100 % de los casos P1 ejecutados y aprobados, con evidencia.
- Ningún defecto crítico o bloqueante abierto.
- Tasa de fallo en P2 de 10 % o menos.
- Ningún acceso entre empresas, en cualquier prioridad.
- Restauración de prueba dentro de RPO 1 h y RTO 4 h (HU-074).
- p95 de 3 s o menos con la carga objetivo (HU-076).
- Dos Superadministradores activos en producción (HU-086).

**NO-GO:** cualquier fallo abierto en P1, más de 10 % de fallos en P2 o cualquier condición anterior sin cumplir. Un caso bloqueado o no ejecutado no cuenta como aprobado.

**Pendiente fuera de pruebas:** confirmación del Product Owner de las decisiones `[SUPUESTO]` y validación legal de la retención y eliminación de datos.

## 5. Mensaje Ejecutivo para Aprobación de Stakeholders

> Para el MVP de NEXUS proponemos probar según riesgo: 74 de 174 casos son críticos y cubren aislamiento entre empresas, acceso, permisos, aprobaciones y documentos. El esfuerzo estimado es de 95.5 horas para una pasada, sin automatización ni retesting; 85.1 % se dedica a riesgos críticos y altos. No recomendamos salir a producción con fallos críticos abiertos, sin una restauración probada o sin medir el rendimiento. Las probabilidades de falla son estimadas porque aún no existe código. Pedimos aprobar este alcance o indicar el límite de horas disponible.
