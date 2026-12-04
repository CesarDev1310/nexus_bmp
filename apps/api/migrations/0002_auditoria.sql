-- Up Migration
-- HU-046: auditoría de solo inserción. La IP vive aparte para poder anonimizarla (D-21).

CREATE TABLE auditoria_contexto (
  id          uuid PRIMARY KEY,
  empresa_id  uuid NOT NULL REFERENCES empresa (id),
  ip          varchar(64)
);

CREATE TABLE auditoria_evento (
  id              uuid PRIMARY KEY,
  empresa_id      uuid         NOT NULL REFERENCES empresa (id),
  usuario_id      uuid,
  fecha           timestamptz  NOT NULL,
  accion          varchar(60)  NOT NULL,
  entidad         varchar(60)  NOT NULL,
  entidad_id      varchar(100),
  resultado       varchar(10)  NOT NULL CHECK (resultado IN ('exito', 'fallo', 'denegado')),
  correlacion_id  uuid         NOT NULL,
  contexto_id     uuid         REFERENCES auditoria_contexto (id)
);
CREATE INDEX auditoria_evento_fecha ON auditoria_evento (empresa_id, fecha DESC);

-- Eventos sin empresa (HU-005 CA8).
CREATE TABLE auditoria_contexto_plataforma (
  id  uuid PRIMARY KEY,
  ip  varchar(64)
);

CREATE TABLE auditoria_plataforma (
  id              uuid PRIMARY KEY,
  usuario_id      uuid,
  fecha           timestamptz  NOT NULL,
  accion          varchar(60)  NOT NULL,
  entidad         varchar(60)  NOT NULL,
  entidad_id      varchar(100),
  resultado       varchar(10)  NOT NULL CHECK (resultado IN ('exito', 'fallo', 'denegado')),
  correlacion_id  uuid         NOT NULL,
  contexto_id     uuid         REFERENCES auditoria_contexto_plataforma (id)
);

ALTER TABLE auditoria_contexto ENABLE ROW LEVEL SECURITY;
ALTER TABLE auditoria_contexto FORCE ROW LEVEL SECURITY;
CREATE POLICY aislamiento ON auditoria_contexto
  USING (empresa_id = empresa_actual()) WITH CHECK (empresa_id = empresa_actual());

ALTER TABLE auditoria_evento ENABLE ROW LEVEL SECURITY;
ALTER TABLE auditoria_evento FORCE ROW LEVEL SECURITY;
CREATE POLICY aislamiento ON auditoria_evento
  USING (empresa_id = empresa_actual()) WITH CHECK (empresa_id = empresa_actual());

CREATE FUNCTION auditoria_inalterable() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'La auditoría es de solo inserción' USING ERRCODE = 'insufficient_privilege';
END
$$;

CREATE TRIGGER solo_insercion BEFORE UPDATE OR DELETE OR TRUNCATE ON auditoria_evento
  FOR EACH STATEMENT EXECUTE FUNCTION auditoria_inalterable();
CREATE TRIGGER solo_insercion BEFORE UPDATE OR DELETE OR TRUNCATE ON auditoria_plataforma
  FOR EACH STATEMENT EXECUTE FUNCTION auditoria_inalterable();

GRANT SELECT, INSERT ON auditoria_evento, auditoria_contexto TO nexus_app;
GRANT INSERT ON auditoria_plataforma, auditoria_contexto_plataforma TO nexus_app;
