# Verificaciones diferidas (sección 10 del catálogo)

La historia que completa cada fila no se cierra sin ejecutarla. Actualizado al construir R1
(2026-12-04).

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

## Pasan a fases posteriores

| Origen | Parte pendiente | Se verifica con |
|---|---|---|
| HU-046 CA1 | Eventos de cada capacidad nueva | La historia que la cree |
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

## Excepción de seguridad abierta (2026-12-03)

`tar` 7.x (severidad alta) llega a través de `@angular/cli`. Solo se usa en herramientas de
desarrollo; las dependencias de producción no tienen vulnerabilidades. El arreglo está en `tar` 8,
que la CLI todavía no admite. Mientras tanto la CI exige severidad crítica en desarrollo.
**Al actualizar la CLI de Angular, volver a `--audit-level=high`.**

## Otro límite conocido

HU-077 CA1: los límites entre módulos se comprueban por importaciones; una consulta SQL escrita a
mano contra tablas ajenas solo la detecta la revisión de código.
