# Verificaciones diferidas (sección 10 del catálogo)

La historia que completa cada fila no se cierra sin ejecutarla. Actualizado al construir R2
(2026-12-05).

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
| CI | Los pasos se ejecutan en local | La CI de R1 no se ha ejecutado: no se subió el código |
| Imágenes | La de R0 se construyó en la CI | Las de R1 no se construyeron |
| HU-080 CA1 | Paquete de una empresa pequeña | Se arma en memoria: falta probarlo con volumen |
| R2 | Criterios de aceptación con pruebas propias | No hay casos de QA escritos para R2 |

## Pasan a fases posteriores

| Origen | Parte pendiente | Se verifica con |
|---|---|---|
| HU-046 CA1 | Eventos de cada capacidad nueva | La historia que la cree |
| HU-025 CA6 | Cierre con saldo de una orden recibida en parte | HU-027 (R3) |
| HU-005 CA4 | Cachés (hoy no hay) | La historia que agregue una |

## Antes de producción

- Purga de sesiones, tokens, marcas de límite, claves de idempotencia, enlaces de descarga,
  exportaciones y notificaciones antiguas. Hoy no se borran.
- Ampliar la lista de contraseñas comprometidas con `PASSWORDS_COMPROMETIDAS_ARCHIVO`; la incluida
  es corta.
- El antimalware reintenta sin límite; tras 5 intentos solo aparece como fallo en el monitoreo.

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

16. El plan de una suscripción es un texto libre: el catálogo de planes llega con HU-050.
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
35. El cierre con saldo (HU-025 CA6) solo se prueba forzando el estado: las recepciones llegan con
    HU-027 (R3), y entonces debe verificarse de extremo a extremo.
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

## Excepción de seguridad abierta (2026-12-03)

`tar` 7.x (severidad alta) llega a través de `@angular/cli`. Solo se usa en herramientas de
desarrollo; las dependencias de producción no tienen vulnerabilidades. El arreglo está en `tar` 8,
que la CLI todavía no admite. Mientras tanto la CI exige severidad crítica en desarrollo.
**Al actualizar la CLI de Angular, volver a `--audit-level=high`.**

## Otro límite conocido

HU-077 CA1: los límites entre módulos se comprueban por importaciones; una consulta SQL escrita a
mano contra tablas ajenas solo la detecta la revisión de código.
