-- Up Migration
-- R3, bloque 1: consumo por empresa (HU-070), planes y límites (HU-050) y "Mi plan" (HU-051).

-- Catálogo de la plataforma, sin empresa (HU-005 CA8). Un límite nulo es "sin límite".
CREATE TABLE operacion.plan (
  id                    uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre                varchar(150) NOT NULL,
  max_usuarios          integer      CHECK (max_usuarios > 0),
  max_almacenamiento_mb integer      CHECK (max_almacenamiento_mb > 0),
  modulos               text[]       NOT NULL,
  activo                boolean      NOT NULL DEFAULT true,
  creado_por            uuid,
  fecha_creacion        timestamptz  NOT NULL DEFAULT now(),
  modificado_por        uuid,
  fecha_modificacion    timestamptz,
  version               integer      NOT NULL DEFAULT 1
);
CREATE UNIQUE INDEX plan_nombre ON operacion.plan (lower(nombre));

-- La última foto del consumo y el umbral ya avisado de cada límite.
CREATE TABLE operacion.consumo_empresa (
  empresa_id           uuid        PRIMARY KEY,
  usuarios_activos     integer     NOT NULL,
  usuarios_invitados   integer     NOT NULL,
  almacenamiento_bytes bigint      NOT NULL,
  modulos              text[]      NOT NULL,
  corte                timestamptz NOT NULL,
  nivel_usuarios       smallint    NOT NULL DEFAULT 0,
  nivel_almacenamiento smallint    NOT NULL DEFAULT 0
);
GRANT SELECT, INSERT, UPDATE ON operacion.plan, operacion.consumo_empresa TO nexus_app;

-- Las suscripciones anteriores conservan su plan como texto y no tienen límites.
ALTER TABLE suscripcion ADD COLUMN plan_id uuid REFERENCES operacion.plan (id);

-- HU-050 CA2. Solo se inserta.
CREATE TABLE suscripcion_historial (
  id             uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id     uuid         NOT NULL REFERENCES empresa (id),
  suscripcion_id uuid         NOT NULL,
  accion         varchar(12)  NOT NULL
                 CHECK (accion IN ('alta', 'renovacion', 'cambio', 'suspension', 'cancelacion')),
  plan           varchar(150) NOT NULL,
  inicio         date         NOT NULL,
  fin            date         NOT NULL,
  usuario_id     uuid         NOT NULL,
  fecha          timestamptz  NOT NULL
);
CREATE INDEX suscripcion_historial_empresa ON suscripcion_historial (empresa_id, fecha DESC);
ALTER TABLE suscripcion_historial ENABLE ROW LEVEL SECURITY;
ALTER TABLE suscripcion_historial FORCE ROW LEVEL SECURITY;
CREATE POLICY aislamiento ON suscripcion_historial USING (empresa_id = empresa_actual())
  WITH CHECK (empresa_id = empresa_actual());
GRANT SELECT, INSERT ON suscripcion_historial TO nexus_app;

-- Los avisos de R3 no siempre nacen de una solicitud: llevan su propio destino.
ALTER TABLE notificacion ADD COLUMN enlace varchar(200);
