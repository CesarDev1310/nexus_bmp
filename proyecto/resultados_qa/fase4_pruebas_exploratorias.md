# Fase 4 — Pruebas exploratorias (SBTM) del MVP

**Base:** `historias_de_usuario_nexus_business_management_platform_v2.4.md`, Fase 2 (casos) y Fase 3 (riesgos)
**Alcance:** 26 grupos P1 y P2 (25 historias y las reglas transversales)
**Estado:** sesiones diseñadas, **sin ejecutar**. No hay hallazgos registrados.

La guía de la skill sugiere de 1 a 3 charters. Se definen 9 porque el alcance es un MVP completo y tres no permitirían sesiones enfocadas. Las hipótesis buscan comportamientos que los 174 casos formales no cubren o cubren solo en parte.

## 1. Test Charters (SBTM)

| Charter | Prioridad | Duración | Misión | Historias |
|---|---|---|---|---|
| CH-01 | P1 | 90 min | **Explorar** el aislamiento entre empresas **con** dos empresas activas, un usuario malicioso y peticiones concurrentes **para descubrir** fugas por caminos indirectos. | HU-005, HU-046 |
| CH-02 | P1 | 90 min | **Explorar** el acceso y la identidad **con** un ex-empleado, varias pestañas y enlaces de correo **para descubrir** formas de entrar o permanecer sin derecho. | HU-001, HU-052, HU-053, HU-054 |
| CH-03 | P1 | 90 min | **Explorar** permisos y estados de cuentas y empresas **con** cambios en caliente y un administrador malintencionado **para descubrir** accesos que sobreviven a su revocación. | HU-009, HU-008, HU-010, HU-004 |
| CH-04 | P1 | 90 min | **Explorar** enrutamiento y decisiones **con** un organigrama que cambia mientras hay etapas abiertas **para descubrir** aprobaciones desviadas, huérfanas o sobre contenido no revisado. | HU-013, HU-019, HU-020, HU-012, HU-058, HU-022 |
| CH-05 | P1 | 90 min | **Explorar** creación, envío y subsanación **con** un usuario impaciente y red inestable **para descubrir** duplicados, pérdidas y reinicios incorrectos. | HU-018, HU-055 |
| CH-06 | P1 | 90 min | **Explorar** adjuntos **con** archivos preparados para engañar y enlaces compartidos **para descubrir** archivos maliciosos o documentos expuestos. | HU-034, HU-087 |
| CH-07 | P2 | 60 min | **Explorar** exportación, entradas de texto y correo **con** datos hostiles, teclado y zoom al 200 % **para descubrir** inyecciones, fugas y barreras de uso. | HU-042, HU-079, TRANSV |
| CH-08 | P2 | 60 min | **Explorar** la recuperación ante desastres **con** una restauración a un punto anterior **para descubrir** incoherencias que reaparecen después. | HU-074, HU-086 |
| CH-09 | P2 | 60 min | **Explorar** el comportamiento bajo carga **con** dos instancias y dependencias lentas o caídas **para descubrir** degradación y estados a medias. | HU-076, HU-079 |

**Tiempo en sesión:** 12 horas (6 de 90 min y 3 de 60 min). Se suman a las 95,5 horas de la Fase 3, para un total de **107,5 horas**. No incluye preparar entornos ni retesting.

**Orden:** CH-01, CH-02, CH-03, CH-04, CH-05, CH-06, CH-08, CH-09, CH-07. Cada sesión empieza cuando sus casos P1 de humo pasan.

## 2. Hipótesis de Prueba (SFDPOT)

Dimensiones: S estructura, F función, D datos, P plataforma, O operación, T tiempo.
En el oráculo, **Duda** indica que las historias no definen el comportamiento: se registra como pregunta, no como defecto.

| ID | Charter | Dim. | Hipótesis de Prueba | Experimento / Ataque Concreto | Señal de Fallo (Oráculo) |
|---|---|---|---|---|---|
| HYP-01 | CH-01 | S | Si el pool reutiliza una conexión, puede conservar la empresa anterior | Alternar 200 peticiones concurrentes de A y B, provocando errores a mitad de transacción | Una respuesta de A contiene datos de B |
| HYP-02 | CH-01 | S | Una tarea en segundo plano puede ejecutarse sin contexto o con uno ajeno | Lanzar exportaciones grandes de A y B a la vez y forzar un reintento | Archivo vacío o con filas de otra empresa |
| HYP-03 | CH-01 | F | Búsquedas y selectores pueden listar datos de otra empresa | Buscar nombres exclusivos de B en usuarios, áreas, aprobadores y notificaciones | Aparece una sugerencia o un conteo de B |
| HYP-04 | CH-01 | D | Los mensajes de error pueden confirmar que algo existe en B | Comparar respuesta y tiempo entre un ID de B y uno inexistente | Mensaje, código o tiempo distinguibles |
| HYP-05 | CH-01 | D | La IP o el texto de usuario pueden falsear la auditoría | Enviar `X-Forwarded-For` inventado y saltos de línea en un motivo | IP falsa registrada o líneas de log fabricadas |
| HYP-06 | CH-02 | F | Entre la contraseña y el segundo factor puede existir una sesión utilizable | Tras ingresar la clave, llamar a la API sin completar TOTP | Cualquier recurso responde 200 |
| HYP-07 | CH-02 | F | Restablecer la contraseña puede levantar un bloqueo o saltar el MFA | Pedir recuperación con una cuenta bloqueada manualmente, otra inactiva y una con MFA | La cuenta vuelve a entrar o no se pide el segundo factor |
| HYP-08 | CH-02 | O | Un enlace de invitación puede seguir vivo tras cambiar las condiciones | Suspender la empresa o desactivar al invitado y después aceptar | Se activa la cuenta |
| HYP-09 | CH-02 | T | Varias pestañas renovando a la vez pueden cerrar la sesión legítima | Abrir 5 pestañas, suspender el equipo y reanudar antes de 30 min | Cierre de sesión inesperado por reutilización de token |
| HYP-10 | CH-02 | S | El botón Atrás o la caché pueden mostrar datos tras cerrar sesión | Cerrar sesión en un equipo compartido y navegar hacia atrás | Se ven registros o adjuntos |
| HYP-11 | CH-03 | D | Campos extra en la petición pueden otorgar roles | Agregar `roles` o `estado` al actualizar el propio perfil | El valor se guarda |
| HYP-12 | CH-03 | F | Combinar Auditor con otro rol puede dar escritura fuera de alcance | Asignar Auditor y Colaborador, y probar crear y editar registros ajenos | Escritura que ninguno de los roles permite por sí solo |
| HYP-13 | CH-03 | T | Una tarea encolada puede completarse tras perder el permiso | Pedir una exportación grande y revocar el rol antes de que termine | **Duda:** ¿se entrega el archivo? |
| HYP-14 | CH-03 | O | Dos administradores pueden dejar la empresa sin ninguno por rutas distintas | A la vez: uno quita el rol al otro y el otro lo bloquea | Quedan cero administradores activos |
| HYP-15 | CH-03 | T | Suspender la empresa con operaciones en curso puede dejarlas a medias | Suspender mientras se envía y se aprueba | Estado, auditoría y notificación no coinciden |
| HYP-16 | CH-04 | T | Un aprobador con la pantalla antigua puede decidir contenido que no vio | Abrir el detalle, observar con otro aprobador del rol, subsanar y aprobar desde la pantalla antigua | La decisión se acepta sobre la versión nueva |
| HYP-17 | CH-04 | F | El escalamiento puede entrar en ciclo o elegir al solicitante | Hacer que solicitante, jefes superiores y respaldo sean la misma persona en distintas combinaciones | Autoaprobación, demora anormal o error 500 |
| HYP-18 | CH-04 | O | Mover un área puede dejar etapas con el aprobador anterior | Cambiar el área padre con etapas abiertas, sin cambiar jefes | **Duda:** ¿la etapa por "jefe superior" se resuelve de nuevo? |
| HYP-19 | CH-04 | T | Combinar suspensión, reasignación y vencimiento puede alterar el plazo | Suspender, reactivar y reasignar una etapa cercana a vencer | Plazo reiniciado, negativo o aviso duplicado |
| HYP-20 | CH-04 | D | Vaciar un rol aprobador puede dejar solicitudes detenidas sin aviso | Quitar el rol a todos sus miembros con etapas abiertas | La etapa no figura "sin aprobador" ni se avisa |
| HYP-21 | CH-05 | T | El autoguardado puede sobrescribir una solicitud ya enviada | Enviar justo cuando se dispara el autoguardado, con red lenta | Datos distintos a los enviados o vuelta a Borrador |
| HYP-22 | CH-05 | O | Dos pestañas con el mismo borrador pueden perder cambios en silencio | Editar campos distintos en ambas y esperar dos ciclos | Se pierde texto sin aviso de conflicto |
| HYP-23 | CH-05 | O | Perder la red durante el envío puede duplicar o dejar sin código | Cortar la red tras pulsar Enviar, recargar y reintentar | Dos solicitudes o un correlativo huérfano |
| HYP-24 | CH-05 | D | "Cambió algún campo" puede evaluarse mal | Subsanar con espacios añadidos, 250 por 250.00, o cambiar y revertir | **Duda:** ¿debe reiniciar el flujo? |
| HYP-25 | CH-05 | T | Cambiar la zona horaria de la empresa cerca de fin de año puede alterar el correlativo | Cambiar la zona y enviar a ambos lados del 1 de enero | Código repetido o con año incoherente |
| HYP-26 | CH-06 | D | El nombre del archivo puede engañar o romper la descarga | Subir `..\..\a.pdf`, nombres de 300 caracteres y con inversión de texto Unicode | Ruta alterada, error 500 o extensión disfrazada |
| HYP-27 | CH-06 | D | Un archivo comprimido preparado puede agotar el analizador | Subir un DOCX con expansión desproporcionada | Análisis colgado o aprobado sin analizar |
| HYP-28 | CH-06 | T | El enlace temporal sigue sirviendo tras perder el permiso | Emitir el enlace, desactivar al usuario y usarlo antes de 5 min; compartirlo con otra empresa | **Duda:** ¿es aceptable que cualquiera con el enlace descargue? |
| HYP-29 | CH-06 | F | El contenido sensible puede escapar por metadatos | Revisar nombres en historial, notificaciones, auditoría y exportaciones | Se revela el nombre o contenido a quien no puede verlo |
| HYP-30 | CH-07 | D | La neutralización puede olvidar columnas o prefijos | Usar `=`, `+`, `-`, `@`, tabulación y retorno en nombres de usuario, área y tipo | La hoja de cálculo interpreta una fórmula |
| HYP-31 | CH-07 | P | El flujo de aprobar puede no completarse con teclado o zoom | Recorrer crear y aprobar sin ratón, con zoom 200 % y lector de pantalla | Foco perdido, control inalcanzable o error no anunciado |
| HYP-32 | CH-07 | S | El enlace del correo puede permitir redirección a otro sitio | Alterar el parámetro de retorno tras abrir el enlace sin sesión | Redirige a un dominio externo |
| HYP-33 | CH-07 | O | Pedir muchos correos puede usarse para acosar o agotar el proveedor | Solicitar recuperación repetida para una cuenta desde varias IP | **Duda:** no hay límite de correos por destinatario |
| HYP-34 | CH-08 | T | Restaurar puede revivir sesiones, enlaces e invitaciones ya anulados | Revocar, restaurar a un punto anterior y reutilizarlos | El acceso revocado vuelve a funcionar |
| HYP-35 | CH-08 | D | Restaurar puede repetir códigos ya comunicados | Enviar tras el punto de restauración, restaurar y enviar otra vez | **Duda:** mismo código para dos solicitudes distintas |
| HYP-36 | CH-08 | S | Base de datos y archivos pueden quedar desalineados | Restaurar entre la carga de un adjunto y su análisis | Registro sin archivo, archivo huérfano o sin analizar descargable |
| HYP-37 | CH-08 | O | Las colas pueden reenviar correos tras restaurar | Restaurar con correos ya enviados y pendientes | Avisos duplicados |
| HYP-38 | CH-09 | S | Los procesos programados pueden duplicarse con dos instancias | Vencer muchas etapas a la vez con ambas activas | Avisos duplicados |
| HYP-39 | CH-09 | T | Un proveedor lento puede frenar las operaciones principales | Agregar 30 s de latencia al correo y al antimalware | Enviar o decidir supera 3 s |
| HYP-40 | CH-09 | O | Reiniciar una instancia puede perder tareas | Apagarla durante una exportación y un envío de correo | Tarea perdida o detenida sin aviso |

### Personas de prueba

| Persona | Comportamiento | Charters |
|---|---|---|
| Usuario impaciente | Doble clic, recarga, Atrás, varias pestañas | CH-05, CH-04 |
| Malicioso interno | Cambia identificadores y campos de la petición | CH-01, CH-03, CH-06 |
| Ex-empleado | Conserva enlaces, correos y sesiones | CH-02, CH-03 |
| Red inestable | Cortes y latencia a mitad de operación | CH-05, CH-09 |
| Usuario de teclado y zoom | Sin ratón, 200 %, pantalla de 360 px | CH-07 |
| Operador bajo presión | Restaura sin revisar efectos posteriores | CH-08 |

## 3. Hoja de Sesión SBTM (plantilla; una por sesión)

- **ID Sesión:** `SBTM-___` | **Tester:** `[Nombre]` | **Fecha:** `[AAAA-MM-DD]` | **Entorno:** `[QA / Staging]` | **Versión probada:** `[___]`
- **Charter ejecutado:** `CH-__`
- **Hipótesis cubiertas:** `HYP-__`
- **Distribución TBS:** Testing: `__%` | Investigación de defectos: `__%` | Preparación: `__%`

### Notas cronológicas

| Minuto | Acción | Observación |
|---|---|---|
| | | |

### Hallazgos

| ID | Tipo (Bug / Duda / UX) | Severidad | Descripción | Pasos de Reproducción | Evidencia / Logs |
|---|---|---|---|---|---|
| | | | | | |

### Próximos pasos
- Preguntas y riesgos abiertos:
- Nuevos charters sugeridos:
- Casos formales a agregar:

**Reglas de registro:** *Bug* contradice una historia o regla; *Duda* no está definido; *UX* funciona pero dificulta el uso. Todo bug de acceso entre empresas es crítico y detiene la salida a producción.

## 4. Preguntas abiertas para el Product Owner

Surgen del diseño y conviene responderlas antes de explorar:

1. Si se pierde un permiso con una exportación en curso, ¿se entrega el archivo? (HYP-13)
2. Al mover un área, ¿las etapas por "jefe del área superior" se resuelven de nuevo? (HYP-18)
3. ¿Qué diferencias cuentan como "cambio" al subsanar? (HYP-24)
4. ¿Es aceptable que un enlace de descarga funcione para quien lo tenga durante 5 min? (HYP-28)
5. ¿Debe limitarse la cantidad de correos por destinatario? (HYP-33)
6. Tras restaurar, ¿cómo se evita repetir códigos y revivir accesos revocados? (HYP-34, HYP-35)
