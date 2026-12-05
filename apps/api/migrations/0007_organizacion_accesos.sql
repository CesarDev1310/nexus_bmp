-- Up Migration
-- HU-012, HU-009, HU-008 y HU-010: organigrama, roles y usuarios.

CREATE TABLE area (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id         uuid         NOT NULL REFERENCES empresa (id),
  nombre             varchar(150) NOT NULL,
  padre_id           uuid,
  jefe_id            uuid,
  activa             boolean      NOT NULL DEFAULT true,
  creado_por         uuid,
  fecha_creacion     timestamptz  NOT NULL DEFAULT now(),
  modificado_por     uuid,
  fecha_modificacion timestamptz,
  version            integer      NOT NULL DEFAULT 1,
  UNIQUE (empresa_id, id),
  FOREIGN KEY (empresa_id, padre_id) REFERENCES area (empresa_id, id),
  FOREIGN KEY (empresa_id, jefe_id) REFERENCES usuario (empresa_id, id)
);
CREATE UNIQUE INDEX area_nombre ON area
  (empresa_id, coalesce(padre_id, '00000000-0000-0000-0000-000000000000'), lower(nombre));

CREATE TABLE cargo (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id         uuid         NOT NULL REFERENCES empresa (id),
  nombre             varchar(150) NOT NULL,
  superior_id        uuid,
  activo             boolean      NOT NULL DEFAULT true,
  creado_por         uuid,
  fecha_creacion     timestamptz  NOT NULL DEFAULT now(),
  modificado_por     uuid,
  fecha_modificacion timestamptz,
  version            integer      NOT NULL DEFAULT 1,
  UNIQUE (empresa_id, id),
  FOREIGN KEY (empresa_id, superior_id) REFERENCES cargo (empresa_id, id)
);
CREATE UNIQUE INDEX cargo_nombre ON cargo (empresa_id, lower(nombre));

ALTER TABLE usuario
  ADD COLUMN area_id  uuid,
  ADD COLUMN cargo_id uuid,
  ADD FOREIGN KEY (empresa_id, area_id) REFERENCES area (empresa_id, id),
  ADD FOREIGN KEY (empresa_id, cargo_id) REFERENCES cargo (empresa_id, id);

CREATE TABLE rol (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id         uuid         NOT NULL REFERENCES empresa (id),
  nombre             varchar(150) NOT NULL,
  -- Identifica a los roles de la sección 3 aunque la empresa los renombre.
  clave              varchar(40),
  permisos           jsonb        NOT NULL DEFAULT '[]',
  especiales         text[]       NOT NULL DEFAULT '{}',
  creado_por         uuid,
  fecha_creacion     timestamptz  NOT NULL DEFAULT now(),
  modificado_por     uuid,
  fecha_modificacion timestamptz,
  version            integer      NOT NULL DEFAULT 1,
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, clave)
);
CREATE UNIQUE INDEX rol_nombre ON rol (empresa_id, lower(nombre));

CREATE TABLE usuario_rol (
  empresa_id uuid NOT NULL,
  usuario_id uuid NOT NULL,
  rol_id     uuid NOT NULL,
  PRIMARY KEY (usuario_id, rol_id),
  FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuario (empresa_id, id),
  FOREIGN KEY (empresa_id, rol_id) REFERENCES rol (empresa_id, id)
);
CREATE INDEX usuario_rol_rol ON usuario_rol (rol_id);

-- HU-008 CA5: responsabilidades que quedaron sin reemplazo tras una baja urgente.
CREATE TABLE alerta_organizacion (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id     uuid          NOT NULL REFERENCES empresa (id),
  usuario_id     uuid          NOT NULL,
  pendientes     text[]        NOT NULL,
  motivo         varchar(2000) NOT NULL,
  fecha_creacion timestamptz   NOT NULL,
  resuelta_en    timestamptz,
  resuelta_por   uuid,
  FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuario (empresa_id, id)
);

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['area', 'cargo', 'rol', 'usuario_rol', 'alerta_organizacion'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY aislamiento ON %I USING (empresa_id = empresa_actual()) '
      'WITH CHECK (empresa_id = empresa_actual())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO nexus_app', t);
  END LOOP;
END
$$;
GRANT DELETE ON rol, usuario_rol TO nexus_app;
