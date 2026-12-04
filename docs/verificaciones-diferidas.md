# Verificaciones diferidas (sección 10 del catálogo)

La historia que completa cada fila no se cierra sin ejecutarla.

## Del catálogo

| Origen | Parte diferida | Se verifica con | Estado |
|---|---|---|---|
| HU-005 CA5 | Aislamiento con usuarios autenticados | HU-001 | Hecho en R0 (TC-008) |
| HU-001 CA3 | MFA y correo de bloqueo | HU-053, HU-079 | Pendiente |
| HU-001 CA4 | Acceso con empresa no activa | HU-004 | Probado cambiando el estado en base (TC-017); falta la transición de HU-004 |
| HU-046 CA1 | Eventos de cada capacidad | La historia que la crea | Pendiente |

## Detectadas al construir R0

| Origen | Parte pendiente | Qué falta |
|---|---|---|
| HU-077 CA2 (TC-001) | Que una falla impida integrar | Repositorio remoto y protección de la rama |
| HU-077 CA3 | Entornos de pruebas y producción desplegados | Elegir proveedor de nube |
| HU-077 CA5 | Gestor de secretos de nube | Elegir proveedor; hoy `EnvSecretsProvider` |
| HU-077 CA5 (TC-003) | TLS y redirección HTTP | Construir la pila `app`; la CI lo comprueba |
| HU-005 CA4 (TC-010) | Archivos, colas, cachés y exportaciones | HU-034 y HU-042 deben usar `claveTenant()` |
| HU-046 CA1 (TC-012) | Auditar decisión y descarga | HU-020 y HU-034 |
| HU-046 CA5 (TC-014) | Atomicidad con una decisión real | HU-020; hoy probado con un recurso ficticio |
| HU-001 CA8 | Usuarios por semilla | HU-008 los reemplaza |
| HU-001 | Contraseñas comprometidas (D-08) | HU-052 |
| HU-001 | Superadministrador sin empresa | HU-086 debe permitir `empresa_id` nulo en identidad |
| Sección 2.2 | `Idempotency-Key` y concurrencia optimista | Primera historia con creación o edición (R1) |
| HU-001 | Purga de sesiones, tokens y marcas de límite antiguas | Tarea programada; definir antes de producción |

## Interpretaciones por confirmar con el Product Owner

1. Durante el bloqueo temporal se responde "Correo o contraseña incorrectos" aunque la clave sea
   correcta, para no confirmarla. El titular se enterará por el correo de HU-079.
2. Reutilizar un token de refresco rotado se acepta hasta 10,000 s inclusive; después revoca.
3. Cerrar sesión y revocar por reutilización se mantienen aunque falle su auditoría.
4. Una petición del cliente con `empresa_id` se rechaza (422) en lugar de ignorarse.
5. La actividad solo se registra cuando la persona provoca una petición al servidor. Escribir en un
   formulario sin enviar no cuenta hasta que exista el autoguardado (HU-018).

## Excepción de seguridad abierta (2026-12-03)

`tar` 7.x (severidad alta) llega a través de `@angular/cli`. Solo se usa en herramientas de
desarrollo; las dependencias de producción no tienen vulnerabilidades. El arreglo está en `tar` 8,
que la CLI todavía no admite. Mientras tanto la CI exige severidad crítica en desarrollo.
**Al actualizar la CLI de Angular, volver a `--audit-level=high`.**

## Otros límites conocidos

- HU-077 CA5: en la pila local, el tráfico interno (Caddy → API → PostgreSQL) va sin TLS. Producción
  debe exigir TLS también hacia la base de datos.
- HU-077 CA1: los límites entre módulos se comprueban por importaciones; una consulta SQL escrita a
  mano contra tablas ajenas solo la detecta la revisión de código.
