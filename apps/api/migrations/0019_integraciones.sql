-- Up Migration
-- R3, bloque 6: credenciales de la API pública (HU-048, HU-068), su registro (HU-069) y los
-- webhooks salientes (HU-081).

CREATE TABLE credencial_api (
  id             uuid         PRIMARY KEY,
  empresa_id     uuid         NOT NULL REFERENCES empresa (id),
  nombre         varchar(150) NOT NULL,
  -- La clave no se guarda: solo su huella SHA-256 y los últimos caracteres para reconocerla.
  huella         char(64)     NOT NULL,
  terminacion    varchar(6)   NOT NULL,
  alcances       text[]       NOT NULL,
  limite_minuto  integer      NOT NULL CHECK (limite_minuto BETWEEN 1 AND 600),
  vence_el       date         NOT NULL,
  creada_por     uuid         NOT NULL,
  fecha_creacion timestamptz  NOT NULL,
  rotada_en      timestamptz,
  revocada_en    timestamptz,
  revocada_por   uuid,
  ultimo_uso     timestamptz,
  version        integer      NOT NULL DEFAULT 1,
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, huella),
  FOREIGN KEY (empresa_id, creada_por) REFERENCES usuario (empresa_id, id)
);
CREATE UNIQUE INDEX credencial_api_nombre ON credencial_api (empresa_id, lower(nombre))
  WHERE revocada_en IS NULL;

CREATE TABLE webhook (
  id                 uuid         PRIMARY KEY,
  empresa_id         uuid         NOT NULL REFERENCES empresa (id),
  nombre             varchar(150) NOT NULL,
  url                varchar(500) NOT NULL,
  eventos            text[]       NOT NULL,
  -- El secreto de firma, cifrado: hace falta leerlo para firmar.
  secreto            bytea        NOT NULL,
  activo             boolean      NOT NULL DEFAULT true,
  creado_por         uuid         NOT NULL,
  fecha_creacion     timestamptz  NOT NULL,
  modificado_por     uuid,
  fecha_modificacion timestamptz,
  version            integer      NOT NULL DEFAULT 1,
  UNIQUE (empresa_id, id)
);
CREATE UNIQUE INDEX webhook_nombre ON webhook (empresa_id, lower(nombre));

CREATE TABLE entrega_webhook (
  id              uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id      uuid         NOT NULL,
  webhook_id      uuid         NOT NULL,
  evento_id       varchar(150) NOT NULL,
  tipo            varchar(60)  NOT NULL,
  cuerpo          text         NOT NULL,
  estado          varchar(10)  NOT NULL CHECK (estado IN ('Pendiente', 'Entregada', 'Fallida')),
  intentos        integer      NOT NULL DEFAULT 0,
  proximo_intento timestamptz  NOT NULL,
  creada          timestamptz  NOT NULL,
  terminada       timestamptz,
  UNIQUE (empresa_id, webhook_id, evento_id),
  FOREIGN KEY (empresa_id, webhook_id) REFERENCES webhook (empresa_id, id)
);
CREATE INDEX entrega_pendiente ON entrega_webhook (empresa_id, proximo_intento)
  WHERE estado = 'Pendiente';

-- HU-069 CA2: qué pasó con cada llamada, sin cuerpos ni secretos.
CREATE TABLE log_integracion (
  id            uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id    uuid         NOT NULL REFERENCES empresa (id),
  fecha         timestamptz  NOT NULL,
  credencial_id uuid,
  webhook_id    uuid,
  operacion     varchar(200) NOT NULL,
  resultado     integer,
  exito         boolean      NOT NULL,
  error         varchar(100)
);
CREATE INDEX log_integracion_reciente ON log_integracion (empresa_id, fecha DESC);

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['credencial_api', 'webhook', 'entrega_webhook', 'log_integracion'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY aislamiento ON %I USING (empresa_id = empresa_actual()) '
      'WITH CHECK (empresa_id = empresa_actual())', t);
  END LOOP;
END
$$;

GRANT SELECT, INSERT, UPDATE ON credencial_api, webhook TO nexus_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON entrega_webhook TO nexus_app;
GRANT SELECT, INSERT, DELETE ON log_integracion TO nexus_app;
