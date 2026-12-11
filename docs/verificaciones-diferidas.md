# Verificaciones diferidas (sección 10 del catálogo)

La historia que completa cada fila no se cierra sin ejecutarla. Actualizado al construir R4
(2026-12-06).

> Para la demostración, cada punto de esta tabla tiene un supuesto que lo cubre con simuladores
> (`demostracion.md`). Eso no cierra la verificación: sigue pendiente para producción.

## Bloquean el lanzamiento

| Origen | Qué falta | Por qué |
|---|---|---|
| HU-077 CA2 (TC-001) | Que una falla impida integrar | Falta proteger la rama principal del repositorio |
| HU-077 CA3 | Entornos de pruebas y producción desplegados | No se eligió proveedor de nube |
| HU-077 CA5 | Gestor de secretos de nube | Mismo motivo; hoy `EnvSecretsProvider` |
| HU-074 CA1 | Programar `npm run respaldo` cada 15 minutos | No hay servidor donde programarlo |
| HU-074 CA2 | Copias en otra ubicación física | Hoy van a una carpeta local |
| HU-074 CA3 (TC-031) | Restauración de prueba en producción | Solo hecha en desarrollo |
| HU-076 CA1 (TC-034) | Carga en un entorno equivalente a producción | Solo medida en un equipo de desarrollo |
| HU-079 CA1 | Proveedor de correo real | Solo probado el simulador |
| HU-086 CA5 | Dos superadministradores reales activos | Se comprueba con `superadmin -- --verificar` |
| HU-080 CA4 | Proveedor de mensajes de texto | No se eligió; en producción no se generan paquetes |
| HU-073 CA3 | Designar responsables y validar plazos legales | Lo decide la empresa operadora |
| HU-049 CA1 y CA2 | Conectores contra Microsoft 365 y Google Workspace reales | Falta registrar una aplicación OAuth en cada proveedor; solo probados contra un simulador |
| HU-068 CA1 | Entorno de pruebas de la API pública | Requiere un despliegue |
| HU-048 CA1 | Secretos en un gestor de secretos | Mismo motivo que HU-077 CA5; las claves se guardan resumidas y los secretos cifrados |
| HU-044 CA5 | Proveedor de IA real y su garantía de no entrenar con datos de la empresa | No se eligió proveedor; el adaptador de Anthropic solo se probó contra un servidor local simulado y la garantía es contractual |
| HU-071 CA1 | Pasarela de pagos real y captura de la tarjeta en su página | No se eligió proveedor; solo probado el simulador, que sirve la página de pago de prueba |
| HU-071 CA2 | Webhook firmado por un proveedor real | La firma HMAC y la idempotencia se probaron con eventos del simulador |
| TC-174 | Flujo en Firefox y Safari | No se descargaron esos navegadores |
| TC-174 | Revisión manual de accesibilidad | Solo reglas automáticas (axe) en las pantallas recorridas |

## Comprobaciones parciales

| Origen | Probado | Falta |
|---|---|---|
| TC-003 | Formato de error y respuesta por TLS en la CI | La redirección de HTTP a HTTPS |
| TC-032 | Cifrado y retención de 29, 30 y 31 días | La ubicación separada |
| TC-118 | Una carga interrumpida no deja registro en la base | Que tampoco quede un archivo en el almacén |
| HU-034 CA4 | Antimalware real comprobado a mano (limpio, 10 MB, EICAR) | En la CI corre el simulado |
| HU-077 CA5 | TLS entre navegador y proxy | TLS interno hacia la API y la base |
| CI | Los pasos se ejecutan en local | La CI de R1, R2 y R3 no se ha ejecutado: no se subió el código |
| Imágenes | La de R0 se construyó en la CI | Las de R1 a R3 no se construyeron |
| HU-080 CA1 | Paquete de una empresa pequeña | Se arma en memoria: falta probarlo con volumen |
| R2 y R3 | Criterios de aceptación con pruebas propias | No hay casos de QA escritos para estas fases |
| HU-049 CA1 | Desconectar borra los tokens; con Google además los revoca | Microsoft no permite revocar el permiso de una sola aplicación |
| HU-068 CA3 | Versión en la ruta y prueba del contrato publicado | El aviso con 90 días es un procedimiento, no código |
| HU-081 CA1 y CA2 | Firma, reintentos y destinos validados con un transporte simulado | Una entrega a un destino externo real |

## Pasan a fases posteriores

| Origen | Parte pendiente | Se verifica con |
|---|---|---|
| HU-046 CA1 | Eventos de cada capacidad nueva | La historia que la cree |
| HU-005 CA4 | Cachés (hoy no hay) | La historia que agregue una |

## Cerradas al construir R3

| Origen | Comprobado con |
|---|---|
| HU-004 CA3 | Una empresa suspendida conserva sus automatizaciones y webhooks pendientes |
| HU-006 CA3 | Los procesos abiertos de gastos incluyen las rendiciones |
| HU-015 CA4 | Presupuestos en desviación y stock mínimo en el inicio |
| HU-025 CA6 | Cierre con saldo tras una recepción parcial real |

## Antes de producción

- Purga de sesiones, tokens, marcas de límite, claves de idempotencia, enlaces de descarga,
  exportaciones y notificaciones antiguas. Hoy no se borran.
- Ampliar la lista de contraseñas comprometidas con `PASSWORDS_COMPROMETIDAS_ARCHIVO`; la incluida
  es corta.
- El antimalware reintenta sin límite; tras 5 intentos solo aparece como fallo en el monitoreo.
- Las ejecuciones de reglas, las entregas de webhooks y los envíos de correo no se purgan (el
  registro de integraciones sí: 90 días).
- Varias tareas en segundo plano recorren las empresas una por una en cada vuelta (con 400 empresas,
  unos 2 segundos cada una de las más lentas): medir con el volumen previsto.

## Interpretaciones por confirmar con el Product Owner

De R0:

1. Durante el bloqueo temporal se responde "Correo o contraseña incorrectos" aunque la clave sea
   correcta, para no confirmarla. El titular se entera por correo.
2. Reutilizar un token de refresco rotado se acepta hasta 10,000 s inclusive; después revoca.
3. Cerrar sesión y revocar por reutilización se mantienen aunque falle su auditoría.
4. Una petición del cliente con `empresa_id` se rechaza (422) en lugar de ignorarse.
5. La actividad solo se registra cuando la persona provoca una petición al servidor.

De R1:

6. La plataforma invita a un administrador de empresa solo mientras no haya ninguno activo.
7. El módulo de configuración no se puede deshabilitar, y el rol administrador conserva consultar,
   crear y editar sobre él.
8. "Jefe superior" es el jefe del área del aprobador o, si el aprobador lo es, el siguiente hacia
   arriba.
9. El asunto es obligatorio para enviar, y los borradores no cuentan en el total del panel.
10. Anular y reasignar requieren el permiso de eliminar solicitudes con alcance de empresa.
11. Una aprobación pendiente no impide desactivar a un usuario: se reasigna sola.
12. El filtro por aprobador incluye lo asignado y lo ya decidido.
13. Exportar respeta el menor de los alcances de consultar y exportar.
14. Cambiar adjuntos no cambia la versión de la solicitud.
15. El vencimiento de una etapa se avisa una sola vez.

De R2:

16. Las suscripciones anteriores al catálogo de planes (HU-050) conservan su plan como texto.
17. Renovar solo procede desde Por vencer, Vencida o Suspendida, con una fecha de fin futura.
18. Cerrar una solicitud requiere el permiso de editar solicitudes con alcance de empresa.
19. Modificar una solicitud cerrada cambia asunto y campos, no los adjuntos.
20. Suprimir datos personales exige que el usuario esté inactivo; los comentarios se conservan.
21. Exportar y suprimir datos personales requiere el permiso de eliminar en configuración.
22. La retención cuenta años desde la desactivación (de 1 a 20; 5 por defecto). La ejecución
    automática audita cada empresa depurada; la manual se audita aunque no borre nada.
23. Mientras rige una delegación, decide el delegado y el titular solo consulta. Si el delegado no
    puede decidir (es el solicitante o decidió la etapa anterior), la conserva el titular.
24. Cada persona gestiona sus delegaciones, una a la vez; el administrador usa la reasignación.
25. Las rutas condicionales se definen por tipo de solicitud, con áreas exactas (sin subáreas) e
    importe principal. La ruta se elige al enviar y de nuevo si un reenvío cambia el contenido.
26. Un día hábil son 24 horas de días laborables. Los plazos en horas siguen siendo corridos.
27. Los avisos de invitación, recuperación y seguridad no tienen canal interno: solo correo.
28. En el panel el periodo es la fecha de creación (como en el listado); en los indicadores, el
    inicio de cada etapa. Los tiempos de decisión son horas corridas, no hábiles.
29. En «por aprobador» cuenta quien decidió; una etapa pendiente vencida se atribuye a cada
    asignado. Los indicadores usan el alcance del permiso de reportes.
30. El tiempo suspendido se registra desde la migración 0011; las suspensiones anteriores no se
    descuentan.
31. En compras, el total aprobado y el de cada orden incluyen el impuesto.
32. El área de una solicitud de compra es la de quien pide y, si no tiene, la del centro de costo.
33. Los centros de costo los administra quien edita la configuración o gestiona gastos en toda la
    empresa. Crear y cambiar proveedores y órdenes exige el permiso de compras en toda la empresa.
34. Las órdenes en Borrador consumen cantidad aprobada (HU-025 CA7). La tolerancia se compara al
    emitir, en moneda base, y la emisión exige que la solicitud siga Aprobada y el proveedor activo.
35. El cierre con saldo (HU-025 CA6) solo procede tras recibir en parte (verificado en R3 con
    HU-027).
36. Un documento de una solicitud o de una orden exige, además del permiso de documentos, poder ver
    el registro. Quien conserva solo la copia de una decisión pasada (D-24) no ve sus documentos.
37. La cuenta bancaria de un proveedor se guarda cifrada y nunca se devuelve completa: solo los
    últimos cuatro caracteres.
38. Un gasto es un tipo de solicitud de la plataforma: usa su flujo, sus adjuntos y sus bandejas, y
    el módulo de gastos necesita el de solicitudes.
39. Cada categoría de gasto pertenece a un tipo de gasto. El área del gasto se declara en el
    formulario y es independiente del área que decide su ruta de aprobación.
40. Un gasto no se modifica ni se cierra una vez aprobado. En revisión no admite la anulación
    administrativa; aprobado, lo anula quien tiene `gastos.anular`.
41. Quien aprueba lee el detalle del gasto con su permiso de solicitudes. El aviso de posible
    duplicado ignora los gastos anulados y rechazados.
42. Los indicadores de gasto y de compras usan el menor de los alcances del módulo y de reportes.
43. Una tarea se asigna a una persona o a un área. Sin tomar, la ven los integrantes de esa área
    exacta; una vez tomada, los demás dejan de verla.
44. Edita una tarea quien la creó o tiene alcance de área o empresa; cambian su estado además el
    responsable; la cancela quien la creó o tiene permiso de eliminar. Comentar exige editar tareas.
45. Asociar una tarea a una solicitud u orden exige que quien la crea pueda verla y no da acceso a
    nadie.
46. En el reporte de compras, filtrar por proveedor deja solo órdenes y las solicitudes nunca
    enviadas no aparecen. El periodo es el envío de la solicitud o la emisión de la orden (si no se
    emitió, su creación) y el responsable es quien pidió o quien creó la orden.
47. El reporte de compras se arma en memoria, con el tope de exportación de 50,000 filas.

De R3:

48. Una empresa sin plan del catálogo no tiene límites. Los usuarios bloqueados ocupan plaza y el
    almacenamiento suma adjuntos y versiones de documentos.
49. Editar los límites de un plan afecta a quienes lo tienen contratado. Bajar de plan no
    deshabilita módulos. Las empresas suspendidas no reciben avisos de consumo.
50. Las existencias las ve quien consulta inventario. Con alcance de área, los activos se filtran
    por el área de su responsable (además de los propios).
51. Las ubicaciones de un almacén son una lista de textos y la de un activo es texto libre. No se
    desactiva un almacén o producto con existencias; la unidad es fija y los decimales no bajan
    después de un movimiento.
52. Revertir un movimiento revierte la operación completa y no se puede revertir de nuevo. La alerta
    de stock también se evalúa al fijar los límites; la reciben quienes tienen el rol de almacén o,
    si no hay, los administradores.
53. El costo de un mantenimiento va en moneda base y su fecha no puede ser futura. Un activo
    asignado se devuelve antes de reasignarlo.
54. Solo se cotiza una solicitud de compra aprobada, una cotización por proveedor y una elegida.
    Pedirla queda registrado, no envía correo. Elegir exige adjunto, y justificación si hay una
    vigente más barata. La comparación empieza con dos respondidas.
55. Reciben compras o almacén; el producto se enlaza al recibir; la fecha no es futura ni anterior a
    la emisión y una recepción no se edita. El historial de compras (HU-027 CA3) es el reporte de
    compras filtrado.
56. Una rendición es una solicitud de un tipo de la plataforma y necesita su flujo. Reúne gastos
    propios en Borrador, que quedan retenidos; si se rechaza o cancela vuelven a Borrador. Cada
    gasto recibe su código al enviarse por primera vez.
57. El administrador no cierra ni anula rendiciones. «El mismo comprobante» es el mismo proveedor y
    número entre rendiciones vigentes.
58. Los presupuestos son anuales o mensuales y pueden coexistir. Los prepara quien crea y aprueba
    gastos en toda la empresa y los aprueba solo el gerente, nunca el autor. Uno aprobado cambia
    mediante un reemplazo.
59. Los umbrales son 80 y 100 por defecto, con un aviso por cruce que se rearma al bajar. Con
    presupuesto 0 no hay porcentaje y cualquier gasto los cruza. Avisan a finanzas y al jefe del
    área.
60. El vencimiento de un documento lo fija quien puede editarlo; los responsables son cualquier
    integrante y renovar es cambiar la fecha. El nombre de un documento sensible no viaja en el
    aviso.
61. Una tarea vence al terminar el día de su fecha límite: el aviso de 24 horas sale ese día y el de
    vencida, al siguiente. No se avisa la autoasignación ni las tareas asignadas solo a un área.
62. Los recordatorios cubren cuatro eventos, vienen apagados y se reinician si el asunto cambia. El
    registro de envíos es la cola de correo, sin el cuerpo. Los asuntos de correos que no son de una
    solicitud no llevan nombres.
63. En solicitudes, «actualización» es un cambio de datos posterior al envío. Una regla tiene una
    acción y corre con los permisos de quien la guardó por última vez; solo se reintentan fallos
    transitorios. «Iniciar flujo» crea y envía una solicitud, y falla si hay campos obligatorios.
64. La clave de la API se guarda resumida y se muestra una vez; los secretos de webhooks y los
    tokens se cifran con `APP_ENCRYPTION_KEY`. Una credencial actúa como quien la creó, limitada a
    sus alcances, y deja de servir si esa persona pierde el permiso.
65. La API pública v1 tiene cuatro operaciones (`docs/api-publica.md`). Un 429 indica `Retry-After:
    60`. El webhook envía solo identificador, estado y código.
66. Hay una conexión de oficina por empresa y por el buzón conectado salen solo los avisos
    operativos. En producción sin aplicación OAuth registrada no se puede conectar (HU-079 CA4).
67. El reporte de inventario reutiliza los listados y sus filtros. «Estado» es bajo mínimo, tipo de
    movimiento o estado del activo; en activos el periodo es el alta y el área, la del responsable.
68. Las tendencias muestran etapas decididas, cumplimiento, tiempo medio, gasto aprobado y compras
    emitidas; una etapa cuenta en el mes en que empezó. Por defecto son 12 meses, y cada serie
    aparece si el módulo está habilitado y se puede consultar. El PDF muestra lo mismo que la
    pantalla.
69. El asistente de IA es opcional por empresa: la administración lo habilita en
    Configuración. Consulta solo lo que la persona puede ver y no ejecuta acciones. Los documentos
    se consultan solo por sus datos (título, tipo, vencimiento), no por su contenido.
70. El rol Auditor ve las anomalías, pero no las revisa. Las anomalías son informativas: la
    revisión es humana y no cambia el registro señalado.
71. No hay proveedor de IA elegido: existe un puerto, un simulador y un adaptador de Anthropic
    verificado solo contra un servidor local. Las respuestas se limpian (sin enlaces, imágenes ni
    marcado) y solo pueden citar fuentes que el sistema entregó.
72. El registro de interacciones guarda 5 años y lo ve solo quien tiene permiso de auditoría; la
    purga por retención alcanza las tablas nuevas.
73. Pagos: el simulador es una página servida por la API fuera de producción. La tarjeta termina
    en 0002 para simular un rechazo. La renovación automática cobra desde 3 días antes del fin;
    los reintentos son a los 3, 7 y 11 días del primer fallo y la gracia de 15 días se cuenta desde
    ese primer fallo.
74. Una suspensión por falta de pago queda a nombre de quien guardó el método de pago. Una empresa
    suspendida no puede iniciar sesión para pagar: se reactiva con el webhook de un pago o por
    la superadministración.
75. Un pago duplicado se registra y se avisa, pero no se aplica dos veces. Un pago que ya no puede
    aplicarse queda auditado con `aplicado: false`.
76. Los enlaces a `/documentos?id=` que cita el asistente se abren en la lista: la pantalla de
    documentos aún no abre un registro por identificador.

## Excepción de seguridad abierta (2026-12-03)

`tar` 7.x (severidad alta) llega a través de `@angular/cli`. Solo se usa en herramientas de
desarrollo; las dependencias de producción no tienen vulnerabilidades. El arreglo está en `tar` 8,
que la CLI todavía no admite. Mientras tanto la CI exige severidad crítica en desarrollo.
**Al actualizar la CLI de Angular, volver a `--audit-level=high`.**

## Otro límite conocido

HU-077 CA1: los límites entre módulos se comprueban por importaciones; una consulta SQL escrita a
mano contra tablas ajenas solo la detecta la revisión de código.
