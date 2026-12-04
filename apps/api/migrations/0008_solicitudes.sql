-- Up Migration
-- HU-017, 019, 013, 034, 087, 018, 020, 055, 056, 021, 058, 022, 040, 041 y 042.

CREATE TABLE tipo_solicitud (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id         uuid         NOT NULL REFERENCES empresa (id),
  nombre             varchar(150) NOT NULL,
  activo             boolean      NOT NULL DEFAULT true,
  version_actual     integer      NOT NULL DEFAULT 1,
  -- Nulo mientras no haya un flujo activo.
  flujo_actual       integer,
  creado_por         uuid,
  fecha_creacion     timestamptz  NOT NULL DEFAULT now(),
  modificado_por     uuid,
  fecha_modificacion timestamptz,
  version            integer      NOT NULL DEFAULT 1,
  UNIQUE (empresa_id, id)
);
CREATE UNIQUE INDEX tipo_solicitud_nombre ON tipo_solicitud (empresa_id, lower(nombre));

-- D-10: formularios y flujos versionados; lo enviado conserva su versión.
CREATE TABLE tipo_version (
  empresa_id     uuid        NOT NULL,
  tipo_id        uuid        NOT NULL,
  numero         integer     NOT NULL,
  campos         jsonb       NOT NULL,
  adjuntos       jsonb       NOT NULL,
  creado_por     uuid,
  fecha_creacion timestamptz NOT NULL,
  PRIMARY KEY (tipo_id, numero),
  FOREIGN KEY (empresa_id, tipo_id) REFERENCES tipo_solicitud (empresa_id, id)
);

CREATE TABLE flujo_version (
  empresa_id     uuid        NOT NULL,
  tipo_id        uuid        NOT NULL,
  numero         integer     NOT NULL,
  etapas         jsonb       NOT NULL CHECK (jsonb_array_length(etapas) BETWEEN 1 AND 5),
  creado_por     uuid,
  fecha_creacion timestamptz NOT NULL,
  PRIMARY KEY (tipo_id, numero),
  FOREIGN KEY (empresa_id, tipo_id) REFERENCES tipo_solicitud (empresa_id, id)
);

CREATE TABLE solicitud (
  id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id          uuid          NOT NULL REFERENCES empresa (id),
  codigo              varchar(30),
  tipo_id             uuid          NOT NULL,
  -- Se fijan en el primer envío.
  tipo_version        integer,
  flujo_version       integer,
  solicitante_id      uuid          NOT NULL,
  area_id             uuid,
  estado              varchar(20)   NOT NULL CHECK (estado IN
                      ('Borrador', 'En revisión', 'Observada', 'Aprobada', 'Rechazada',
                       'Cancelada', 'Cerrada')),
  asunto              varchar(150)  NOT NULL DEFAULT '',
  valores             jsonb         NOT NULL DEFAULT '{}',
  -- Importe principal (D-15).
  importe             numeric(18,2),
  moneda              char(3),
  tipo_cambio         numeric(18,6),
  con_importes        boolean       NOT NULL DEFAULT false,
  ronda               integer       NOT NULL DEFAULT 0,
  etapa_actual        integer,
  -- Contenido tal como se envió, para saber si cambió al subsanar (HU-055).
  enviado             jsonb,
  fecha_creacion      timestamptz   NOT NULL,
  fecha_envio         timestamptz,
  fecha_actualizacion timestamptz   NOT NULL,
  version             integer       NOT NULL DEFAULT 1,
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, codigo),
  FOREIGN KEY (empresa_id, tipo_id) REFERENCES tipo_solicitud (empresa_id, id),
  FOREIGN KEY (empresa_id, solicitante_id) REFERENCES usuario (empresa_id, id),
  FOREIGN KEY (empresa_id, area_id) REFERENCES area (empresa_id, id)
);
CREATE INDEX solicitud_listado ON solicitud (empresa_id, fecha_creacion DESC, id);
CREATE INDEX solicitud_solicitante ON solicitud (empresa_id, solicitante_id);
CREATE INDEX solicitud_area ON solicitud (empresa_id, area_id);
CREATE INDEX solicitud_estado ON solicitud (empresa_id, estado);

CREATE TABLE etapa (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id            uuid        NOT NULL,
  solicitud_id          uuid        NOT NULL,
  ronda                 integer     NOT NULL,
  numero                integer     NOT NULL,
  definicion            jsonb       NOT NULL,
  estado                varchar(20) NOT NULL CHECK (estado IN
                        ('Activa', 'Aprobada', 'Rechazada', 'Observada', 'Anulada')),
  aprobadores           uuid[]      NOT NULL,
  -- Todos los que estuvieron asignados: quien dejó de estarlo recibe 409, no 404.
  asignados             uuid[]      NOT NULL,
  origen                varchar(20) NOT NULL,
  inicio                timestamptz NOT NULL,
  vence_en              timestamptz,
  vencida_notificada_en timestamptz,
  decidido_por          uuid,
  decidido_en           timestamptz,
  FOREIGN KEY (empresa_id, solicitud_id) REFERENCES solicitud (empresa_id, id)
);
CREATE UNIQUE INDEX etapa_activa ON etapa (solicitud_id) WHERE estado = 'Activa';
CREATE INDEX etapa_solicitud ON etapa (solicitud_id, ronda, numero);
CREATE INDEX etapa_aprobadores ON etapa USING gin (aprobadores) WHERE estado = 'Activa';

-- Historial inalterable, incluidas las decisiones (HU-020 CA5, HU-021 CA1).
CREATE TABLE solicitud_evento (
  id           bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  empresa_id   uuid        NOT NULL,
  solicitud_id uuid        NOT NULL,
  tipo         varchar(30) NOT NULL,
  usuario_id   uuid,
  fecha        timestamptz NOT NULL,
  ronda        integer     NOT NULL,
  etapa        integer,
  comentario   varchar(2000),
  detalle      jsonb       NOT NULL DEFAULT '{}',
  FOREIGN KEY (empresa_id, solicitud_id) REFERENCES solicitud (empresa_id, id)
);
CREATE INDEX solicitud_evento_solicitud ON solicitud_evento (solicitud_id, id);

CREATE TABLE adjunto (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id       uuid         NOT NULL,
  solicitud_id     uuid         NOT NULL,
  requisito        varchar(50),
  nombre           varchar(150) NOT NULL,
  tipo             varchar(100) NOT NULL,
  tamano           integer      NOT NULL CHECK (tamano BETWEEN 1 AND 10485760),
  clave            text         NOT NULL,
  sha256           char(64)     NOT NULL,
  analisis         varchar(10)  NOT NULL CHECK (analisis IN ('Pendiente', 'Limpio', 'Infectado')),
  intentos         integer      NOT NULL DEFAULT 0,
  proximo_analisis timestamptz  NOT NULL,
  sensible         boolean      NOT NULL DEFAULT false,
  autor_id         uuid         NOT NULL,
  fecha_creacion   timestamptz  NOT NULL,
  -- Formó parte de un envío: al retirarlo se conserva (HU-034 CA5).
  enviado          boolean      NOT NULL DEFAULT false,
  retirado_en      timestamptz,
  FOREIGN KEY (empresa_id, solicitud_id) REFERENCES solicitud (empresa_id, id)
);
CREATE INDEX adjunto_solicitud ON adjunto (solicitud_id);
CREATE INDEX adjunto_pendiente ON adjunto (proximo_analisis) WHERE analisis = 'Pendiente';

CREATE TABLE enlace_descarga (
  hash       bytea       PRIMARY KEY,
  empresa_id uuid        NOT NULL REFERENCES empresa (id),
  adjunto_id uuid        NOT NULL REFERENCES adjunto (id) ON DELETE CASCADE,
  usuario_id uuid        NOT NULL,
  expira_en  timestamptz NOT NULL
);

-- HU-018 CA6: por empresa, tipo de documento y año; nunca por prefijo.
CREATE TABLE correlativo (
  empresa_id uuid        NOT NULL REFERENCES empresa (id),
  documento  varchar(20) NOT NULL,
  anio       integer     NOT NULL,
  ultimo     integer     NOT NULL,
  PRIMARY KEY (empresa_id, documento, anio)
);

-- Sección 2.2: reintentos con Idempotency-Key.
CREATE TABLE idempotencia (
  empresa_id uuid         NOT NULL REFERENCES empresa (id),
  usuario_id uuid         NOT NULL,
  clave      varchar(100) NOT NULL,
  huella     char(64)     NOT NULL,
  respuesta  jsonb,
  fecha      timestamptz  NOT NULL,
  PRIMARY KEY (empresa_id, usuario_id, clave)
);

CREATE TABLE notificacion (
  id           uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id   uuid         NOT NULL,
  usuario_id   uuid         NOT NULL,
  tipo         varchar(30)  NOT NULL,
  titulo       varchar(200) NOT NULL,
  solicitud_id uuid,
  clave_evento varchar(200) NOT NULL,
  creada       timestamptz  NOT NULL,
  leida_en     timestamptz,
  UNIQUE (empresa_id, usuario_id, clave_evento),
  FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuario (empresa_id, id)
);
CREATE INDEX notificacion_usuario ON notificacion (usuario_id, creada DESC);

-- HU-076 CA3: las exportaciones grandes se generan en segundo plano.
CREATE TABLE exportacion (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id     uuid        NOT NULL,
  usuario_id     uuid        NOT NULL,
  formato        varchar(4)  NOT NULL CHECK (formato IN ('csv', 'xlsx')),
  filtro         jsonb       NOT NULL,
  estado         varchar(10) NOT NULL CHECK (estado IN ('Pendiente', 'Lista', 'Fallida')),
  filas          integer,
  clave          text,
  intentos       integer     NOT NULL DEFAULT 0,
  reservada_hasta timestamptz,
  fecha_creacion timestamptz NOT NULL,
  FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuario (empresa_id, id)
);

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['tipo_solicitud', 'tipo_version', 'flujo_version', 'solicitud',
    'etapa', 'solicitud_evento', 'adjunto', 'enlace_descarga', 'correlativo', 'idempotencia',
    'notificacion', 'exportacion'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY aislamiento ON %I USING (empresa_id = empresa_actual()) '
      'WITH CHECK (empresa_id = empresa_actual())', t);
    EXECUTE format('GRANT SELECT, INSERT ON %I TO nexus_app', t);
  END LOOP;
END
$$;
-- Versiones e historial no se modifican; lo demás sí.
GRANT UPDATE ON tipo_solicitud, solicitud, etapa, adjunto, correlativo, idempotencia,
  notificacion, exportacion TO nexus_app;
GRANT DELETE ON adjunto, enlace_descarga TO nexus_app;
