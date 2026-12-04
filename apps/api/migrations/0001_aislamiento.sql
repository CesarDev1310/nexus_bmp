-- Up Migration
-- HU-005: aislamiento multiempresa con Row Level Security (D-13).

-- Empresa activa de la transacción. NULL sin contexto, así las políticas no dejan pasar filas.
CREATE FUNCTION empresa_actual() RETURNS uuid
LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('app.empresa_id', true), '')::uuid $$;

CREATE TABLE empresa (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  razon_social              varchar(150) NOT NULL,
  nombre_comercial          varchar(150) NOT NULL,
  identificador_tributario  varchar(30)  NOT NULL,
  pais                      char(2)      NOT NULL,
  moneda                    char(3)      NOT NULL,
  zona_horaria              varchar(64)  NOT NULL,
  estado                    varchar(20)  NOT NULL
                            CHECK (estado IN ('Activa', 'Suspendida', 'Desactivada')),
  creado_por                uuid,
  fecha_creacion            timestamptz  NOT NULL DEFAULT now(),
  modificado_por            uuid,
  fecha_modificacion        timestamptz,
  version                   integer      NOT NULL DEFAULT 1,
  UNIQUE (pais, identificador_tributario)
);

CREATE TABLE usuario (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id          uuid         NOT NULL REFERENCES empresa (id),
  nombres             varchar(150) NOT NULL,
  apellidos           varchar(150) NOT NULL,
  creado_por          uuid,
  fecha_creacion      timestamptz  NOT NULL DEFAULT now(),
  modificado_por      uuid,
  fecha_modificacion  timestamptz,
  version             integer      NOT NULL DEFAULT 1,
  UNIQUE (empresa_id, id)
);

ALTER TABLE empresa ENABLE ROW LEVEL SECURITY;
ALTER TABLE empresa FORCE ROW LEVEL SECURITY;
CREATE POLICY aislamiento ON empresa
  USING (id = empresa_actual()) WITH CHECK (id = empresa_actual());

ALTER TABLE usuario ENABLE ROW LEVEL SECURITY;
ALTER TABLE usuario FORCE ROW LEVEL SECURITY;
CREATE POLICY aislamiento ON usuario
  USING (empresa_id = empresa_actual()) WITH CHECK (empresa_id = empresa_actual());

REVOKE ALL ON FUNCTION empresa_actual() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION empresa_actual() TO nexus_app;
GRANT USAGE ON SCHEMA public TO nexus_app;
GRANT SELECT ON empresa, usuario TO nexus_app;
