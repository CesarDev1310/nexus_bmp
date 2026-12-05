-- Up Migration
-- R3, bloque 6: conectores con Microsoft 365 y Google Workspace (HU-049).

-- Una conexión por empresa. Los tokens, cifrados.
CREATE TABLE conexion_oficina (
  empresa_id     uuid         PRIMARY KEY REFERENCES empresa (id),
  proveedor      varchar(10)  NOT NULL CHECK (proveedor IN ('microsoft', 'google')),
  cuenta         varchar(254) NOT NULL,
  tokens         bytea        NOT NULL,
  calendario     boolean      NOT NULL,
  correo         boolean      NOT NULL,
  conectada_por  uuid         NOT NULL,
  fecha_conexion timestamptz  NOT NULL,
  ultimo_error   varchar(100)
);

-- Autorizaciones a medio camino: un solo uso y diez minutos de vida.
CREATE TABLE autorizacion_oficina (
  empresa_id  uuid        NOT NULL REFERENCES empresa (id),
  estado      char(64)    NOT NULL,
  proveedor   varchar(10) NOT NULL,
  verificador bytea       NOT NULL,
  calendario  boolean     NOT NULL,
  correo      boolean     NOT NULL,
  usuario_id  uuid        NOT NULL,
  vence       timestamptz NOT NULL,
  PRIMARY KEY (empresa_id, estado)
);

-- Qué evento del calendario externo corresponde a cada plazo.
CREATE TABLE evento_calendario (
  empresa_id uuid         NOT NULL REFERENCES empresa (id),
  clave      varchar(100) NOT NULL,
  externo_id varchar(500) NOT NULL,
  huella     char(64)     NOT NULL,
  PRIMARY KEY (empresa_id, clave)
);

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['conexion_oficina', 'autorizacion_oficina', 'evento_calendario'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY aislamiento ON %I USING (empresa_id = empresa_actual()) '
      'WITH CHECK (empresa_id = empresa_actual())', t);
  END LOOP;
END
$$;

GRANT SELECT, INSERT, UPDATE, DELETE
  ON conexion_oficina, autorizacion_oficina, evento_calendario TO nexus_app;
