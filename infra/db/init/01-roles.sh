#!/bin/sh
# Roles y bases de datos (HU-005 CA2). La aplicación nunca es dueña de las tablas
# ni puede omitir Row Level Security.
set -eu

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v migrator_password="$DB_MIGRATOR_PASSWORD" \
  -v app_password="$DB_APP_PASSWORD" <<'SQL'
CREATE ROLE nexus_migrator LOGIN PASSWORD :'migrator_password'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
CREATE ROLE nexus_app LOGIN PASSWORD :'app_password'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;

CREATE DATABASE nexus OWNER nexus_migrator;
CREATE DATABASE nexus_test OWNER nexus_migrator;

REVOKE ALL ON DATABASE nexus, nexus_test FROM PUBLIC;
GRANT CONNECT ON DATABASE nexus, nexus_test TO nexus_app;
SQL
