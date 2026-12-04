# Procedimientos de operación

Los comandos se ejecutan en la raíz del proyecto, en el servidor, y leen `.env`.

## 1. Respaldos (HU-074)

Qué se guarda en `RESPALDO_DIR`, cifrado con `BACKUP_KEY`:

| Carpeta | Contenido | Retención |
|---|---|---|
| `base/` | Copia completa de la base, una al día | 30 días; la última nunca se borra |
| `wal/` | Registro de cambios, para volver a un instante | 30 días |
| `archivos/` | Adjuntos y logotipos | No se depura |

```sh
npm run respaldo               # copia lo nuevo; crea la copia base si la última tiene 24 h
npm run respaldo -- --base     # fuerza una copia base
```

Un fallo queda en `respaldos/alertas.log`, en `operacion.alerta` y en un correo a
`ALERTAS_CORREO` (CA4).

Antes de producción:

- Programar `npm run respaldo` cada 15 minutos (RPO exigido: 1 h). Nada lo programa todavía.
- Apuntar `RESPALDO_DIR` a otra ubicación física.
- Guardar `BACKUP_KEY` aparte de las copias. Sin ella no se pueden leer.

## 2. Restauración

La restauración se hace siempre **al lado** del servicio y se revisa antes de usarla.

1. Elegir el instante, en UTC, anterior al fallo.
2. Restaurar la base en un contenedor aislado (puerto 55499):

   ```sh
   npm run restaurar -- --hasta 2026-12-04T10:59:00Z
   ```

3. Restaurar los archivos en un contenedor de almacenamiento vacío:

   ```sh
   npm run restaurar:archivos -- --contenedor nexus-restaurado
   ```

4. Comprobar los datos en la base restaurada (empresas, solicitudes recientes, auditoría).
5. Para ponerla en servicio: detener la API, apuntar `DB_HOST`, `DB_PORT` y `S3_BUCKET` a lo
   restaurado y arrancar. Conservar la base dañada hasta cerrar el incidente.
6. Anotar instante recuperado, duración y quién lo hizo.

Si no se pone en servicio, retirar el contenedor aislado:

```sh
docker rm -f nexus-restauracion
```

```sh
docker volume rm nexus-restauracion
```

## 3. Prueba de restauración (CA3)

Obligatoria antes del lanzamiento y cada trimestre. RTO: 4 h.

```sh
npm run respaldo:simulacro
```

Crea una base y archivos de prueba, respalda, restaura a un instante y compara. No modifica los
datos de la aplicación.

| Fecha | Entorno | Resultado | Restauración | Responsable |
|---|---|---|---|---|
| 2026-12-04 | Desarrollo local (Docker, Windows) | TC-031 a TC-033 correctos | 57 s | Ejecución automática |

La prueba en el entorno de producción, con volumen real de datos, está pendiente: ese entorno
todavía no existe.

## 4. Prueba de carga (HU-076, TC-034)

Usa una base aparte, `nexus_carga` (100 empresas y 20 000 cuentas), que el primer comando **borra y
vuelve a crear**. La contraseña de las cuentas es `SEED_PASSWORD`. Con los contenedores arriba:

```sh
npm run build -w apps/api
npm run carga:datos -w apps/api
```

En una terminal, una API contra esa base (Git Bash o Linux):

```sh
cd apps/api && DB_NAME=nexus_carga API_PORT=3002 ANTIVIRUS_MODO=simulado node dist/main.js
```

En otra, k6 en un contenedor (500 usuarios, 2 minutos de rampa y 30 sostenidos):

```sh
docker run --rm -i -e CLAVE="<SEED_PASSWORD>" grafana/k6:0.55.0 run - < scripts/carga/carga.js
```

Criterio: percentil 95 de 3 s o menos en listado, detalle, creación, envío y decisión, y menos del
2 % de errores. Para un ensayo corto: `-e USUARIOS=25 -e RAMPA=10s -e DURACION=90s`.

Volver a generar los datos antes de repetir la prueba.

## 5. Superadministradores (HU-086)

### Instalación

```sh
npm run superadmin -- --correo persona@dominio --nombres Nombre --apellidos Apellido
```

Solo crea la cuenta si no hay ninguna. La persona define su contraseña con el enlace que recibe y
configura el segundo factor en su primer ingreso. Después crea al segundo Superadministrador desde
la pantalla **Superadministradores**.

Antes de lanzar, debe terminar sin error (exige dos cuentas activas):

```sh
npm run superadmin -- --verificar
```

### Uno perdió su contraseña o su segundo factor

Otro Superadministrador la restablece desde la plataforma, con motivo (CA6). No se usa el servidor.

### Se perdieron todas las cuentas (CA7)

Requiere dos personas distintas: una de **operaciones** y otra de **seguridad**.

1. Abrir un incidente y verificar la identidad del titular por un canal independiente del correo.
2. Ambas personas revisan el correo de la cuenta que se va a recuperar.
3. En el servidor, con ambas presentes:

   ```sh
   npm run superadmin -- --recuperar --correo persona@dominio --operaciones "Nombre Apellido" --seguridad "Nombre Apellido" --motivo "Incidente y verificación hecha"
   ```

4. El comando borra el segundo factor, anula la contraseña, cierra las sesiones, deja constancia en
   la auditoría de plataforma y envía un enlace al titular.
5. El titular define la contraseña y vuelve a configurar el segundo factor.
6. Repetir para la segunda cuenta o crearla desde la plataforma, y ejecutar `--verificar`.
7. Cerrar el incidente.

Si el correo no funciona, agregar `--mostrar-enlace` y entregar el enlace en persona. El enlace da
acceso a la cuenta: no copiarlo en tickets ni chats.

El comando no comprueba la identidad de las dos personas; solo registra sus nombres. El control
real es quién tiene acceso al servidor.
