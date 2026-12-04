# Resultados de la fase R0 (2026-12-03)

Ejecutado en local (Windows 11, Node 24, PostgreSQL 16 en Docker). La CI está definida pero
**no se ha ejecutado**: no hay repositorio remoto.

## Casos de la fase 2 de QA

| TC | Historia | Resultado | Nota |
|---|---|---|---|
| TC-001 | HU-077 | Diferido | Falta remoto y rama protegida |
| TC-002 | HU-077 | Pasa | |
| TC-003 | HU-077 | Parcial | Pasa el formato de error; HTTP/TLS sin probar (imágenes no construidas) |
| TC-004 | HU-077 | Pasa | Secretos leídos de `.env`; falta gestor de nube |
| TC-005 a TC-007 | HU-005 | Pasa | |
| TC-008, TC-009 | HU-005 | Pasa | Con un recurso ficticio que solo existe en pruebas |
| TC-010 | HU-005 | Diferido | Solo probado `claveTenant()`; no hay archivos ni exportaciones |
| TC-011 | HU-046 | Pasa | |
| TC-012 | HU-046 | Diferido | No hay decisiones ni descargas todavía |
| TC-013 | HU-046 | Pasa | |
| TC-014 | HU-046 | Pasa | Con recurso ficticio y con el inicio de sesión |
| TC-015 a TC-017 | HU-001 | Pasa | |
| TC-018 | HU-001 | Pasa | El correo de bloqueo se difiere a HU-079 |
| TC-019 a TC-023 | HU-001 | Pasa | |
| TC-024 | HU-001 | Pasa | Tiempos en la API; el aviso en pantalla se prueba con respuesta simulada |
| TC-025 | HU-001 | Pasa | |

Condición de salida de R0 (aislamiento entre dos empresas con usuarios autenticados **en CI**):
la prueba existe y pasa en local; queda por ejecutarla en CI.
