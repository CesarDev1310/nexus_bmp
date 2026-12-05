-- Up Migration
-- HU-079: bandeja de salida de correo. HU-075 CA3 y HU-074 CA4: alertas de operación.
-- Viven fuera de `public` porque las recorre el proceso en segundo plano para todas las empresas.

CREATE SCHEMA cola;

CREATE TABLE cola.correo (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clave_evento     varchar(200) NOT NULL UNIQUE,
  empresa_id       uuid,
  destinatario     varchar(254) NOT NULL,
  asunto           varchar(200) NOT NULL,
  cuerpo           text,
  -- Los correos operativos se pausan mientras la empresa esté suspendida (HU-004 CA3).
  operativo        boolean      NOT NULL DEFAULT false,
  estado           varchar(10)  NOT NULL DEFAULT 'Pendiente'
                   CHECK (estado IN ('Pendiente', 'Enviado', 'Fallido', 'Omitido')),
  intentos         integer      NOT NULL DEFAULT 0,
  proximo_intento  timestamptz  NOT NULL,
  creado_en        timestamptz  NOT NULL,
  enviado_en       timestamptz,
  ultimo_error     varchar(100)
);
CREATE INDEX correo_pendiente ON cola.correo (proximo_intento) WHERE estado = 'Pendiente';

CREATE SCHEMA operacion;

CREATE TABLE operacion.alerta (
  id       uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo     varchar(40)  NOT NULL,
  detalle  varchar(300) NOT NULL,
  fecha    timestamptz  NOT NULL
);

GRANT USAGE ON SCHEMA cola, operacion TO nexus_app;
GRANT SELECT, INSERT, UPDATE ON cola.correo TO nexus_app;
GRANT SELECT, INSERT ON operacion.alerta TO nexus_app;
