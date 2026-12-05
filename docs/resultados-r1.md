# Resultados de la fase R1 (2026-12-04)

Ejecutado en local (Windows 11, Node 24, PostgreSQL 16, versitygw, Mailpit y ClamAV en Docker).
**La CI de R1 no se ha ejecutado**: el código no se ha subido.

## Resumen

| Comprobación | Resultado |
|---|---|
| Pruebas de la API (unitarias e integración) | 281 de 281 |
| Pruebas web unitarias | 13 de 13 |
| Extremo a extremo (escritorio y 360 px) | 18 de 18 en Chromium, Chrome y Edge |
| Formato, lint, límites entre módulos, contrato y compilación | Sin errores |
| Dependencias de producción (`npm audit`) | 0 vulnerabilidades |
| CI, imágenes de contenedor y análisis de secretos de la CI | No ejecutados |

## Cómo leer esta tabla

"Pasa" significa que una prueba automatizada que cita el caso termina en verde. No es una revisión
de QA independiente: las pruebas las escribió quien escribió el código.

## Casos de la fase 2 de QA

| Historia | Casos | Resultado | Nota |
|---|---|---|---|
| HU-075 Monitoreo | TC-026 a TC-030 | Pasa | |
| HU-074 Respaldos | TC-031 a TC-033 | Parcial | Simulacro correcto en desarrollo; ver abajo |
| HU-076 Rendimiento | TC-034 | Parcial | Medido en un equipo de desarrollo; ver "Carga" |
| HU-076 Rendimiento | TC-035, TC-036 | Pasa | |
| HU-079 Correo | TC-037 a TC-039 | Pasa | Contra el simulador |
| HU-052 Contraseñas | TC-040 a TC-045 | Pasa | |
| HU-053 Segundo factor | TC-046 a TC-051 | Pasa | |
| HU-086 Superadministrador | TC-052 a TC-057 | Pasa | |
| HU-003 Empresas | TC-058 a TC-063 | Pasa | |
| HU-054 Primer administrador | TC-064 a TC-066 | Pasa | |
| HU-004 Estado de empresa | TC-067 a TC-069 | Pasa | |
| HU-006 Módulos | TC-070 a TC-074 | Pasa | |
| HU-012 Organización | TC-075 a TC-079 | Pasa | |
| HU-009 Roles | TC-080 a TC-084 | Pasa | |
| HU-008 Usuarios | TC-085 a TC-090 | Pasa | |
| HU-010 Permisos | TC-091 a TC-093 | Pasa | |
| HU-002 Menú y móvil | TC-094 a TC-096 | Pasa | TC-096 en el proyecto `movil-360` de extremo a extremo |
| HU-017 Tipos y formularios | TC-097 a TC-102 | Pasa | |
| HU-019 Flujos | TC-103 a TC-107 | Pasa | |
| HU-013 Aprobadores | TC-108 a TC-112 | Pasa | |
| HU-034 Adjuntos | TC-113 a TC-117, TC-119 | Pasa | |
| HU-034 Adjuntos | TC-118 | Parcial | Sin comprobar archivos huérfanos en el almacén |
| HU-087 Documentos sensibles | TC-120 a TC-123 | Pasa | |
| HU-018 Crear y enviar | TC-124 a TC-131 | Pasa | |
| HU-020 Decidir | TC-132 a TC-137 | Pasa | |
| HU-055 Subsanación | TC-138 a TC-140 | Pasa | |
| HU-056 Cancelar y anular | TC-141 a TC-144 | Pasa | |
| HU-021 Historial | TC-145 a TC-148 | Pasa | |
| HU-022 Plazos | TC-149 a TC-152 | Pasa | |
| HU-058 Reasignación | TC-153 a TC-155 | Pasa | |
| HU-040 Notificaciones | TC-156 a TC-158 | Pasa | |
| HU-041 Correos | TC-159 a TC-161 | Pasa | |
| HU-014 Panel | TC-162 a TC-164 | Pasa | |
| HU-042 Exportación | TC-165 a TC-169 | Pasa | |
| Transversales | TC-170 a TC-173 | Pasa | |
| Transversales | TC-174 | Parcial | Chromium, Chrome y Edge; faltan Firefox y Safari |

Casos que R0 dejó diferidos y ahora pasan: TC-010 (archivos y exportaciones por empresa) y TC-012
(auditoría de decisión y descarga). Siguen abiertos TC-001 y la redirección HTTP de TC-003.

## Respaldos (2026-12-04)

`npm run respaldo:simulacro`: recupera hasta el instante pedido y nada posterior, restauración en
57 s (RTO 4 h), archivo cifrado en la copia y devuelto íntegro a un almacén vacío, y alerta ante un
respaldo fallido. Falta repetirlo en producción y en otra ubicación física.

## Carga (TC-034)

500 usuarios virtuales y 20 000 cuentas (100 empresas), 2 minutos de rampa y 30 sostenidos, con una
sola instancia de la API. 348 081 peticiones, 181 por segundo, **0 errores**.

| Operación | Peticiones | Percentil 95 | Máximo | Límite |
|---|---|---|---|---|
| Listado | 145 316 | 0,84 s | 2,01 s | 3 s |
| Detalle | 138 952 | 0,85 s | 2,02 s | 3 s |
| Creación | 20 724 | 0,85 s | 2,00 s | 3 s |
| Envío | 20 724 | 0,96 s | 2,13 s | 3 s |
| Decisión | 20 465 | 0,91 s | 2,09 s | 3 s |

Condiciones que limitan la conclusión:

- Todo en un mismo equipo de desarrollo (24 hilos): API, base de datos y generador de carga.
- Pausas de 3 a 4,5 s entre acciones, más exigentes que un uso normal. Con pausas de 5 a 15 s las
  conexiones se reabrían sin parar y el puente de red de Docker hacia el equipo agotaba el tiempo de
  conexión; la misma API respondía sin fallos a las conexiones abiertas desde el propio equipo.
- Solicitudes sin adjuntos y 100 por empresa de historial.

Falta repetirla en un entorno equivalente a producción.

## Defectos encontrados al verificar R1 y corregidos

- Una conexión de PostgreSQL cortada en medio de una transacción terminaba el proceso de la API.
- Dieciocho archivos no cumplían el formato; la CI habría fallado.
- La CI no levantaba el almacén ni el correo que las pruebas necesitan.
- No había forma de restaurar en bloque los archivos respaldados.
- La plataforma ofrecía invitar un administrador aun habiendo uno activo.
- Al recargar con el límite de peticiones agotado (o con un fallo del servidor), la web mostraba la
  pantalla de ingreso como si la sesión se hubiera perdido.
