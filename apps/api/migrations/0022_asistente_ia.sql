-- Up Migration
-- R4, bloque 1: asistente de IA (HU-044), registro de interacciones (HU-072) y anomalías (HU-045).

-- El asistente envía datos de la empresa a un proveedor externo: nace apagado y lo enciende quien
-- administra la empresa.
CREATE TABLE ia_configuracion (
  empresa_id         uuid        PRIMARY KEY REFERENCES empresa (id),
  habilitado         boolean     NOT NULL DEFAULT false,
  -- Última vez que se buscaron anomalías en la empresa.
  ultimo_analisis    timestamptz,
  modificado_por     uuid,
  fecha_modificacion timestamptz NOT NULL
);
ALTER TABLE ia_configuracion ENABLE ROW LEVEL SECURITY;
ALTER TABLE ia_configuracion FORCE ROW LEVEL SECURITY;
CREATE POLICY aislamiento ON ia_configuracion USING (empresa_id = empresa_actual())
  WITH CHECK (empresa_id = empresa_actual());
GRANT SELECT, INSERT, UPDATE ON ia_configuracion TO nexus_app;

-- HU-072 CA1. Solo se inserta: ni el sistema puede reescribir lo que dijo la IA.
CREATE TABLE interaccion_ia (
  id             uuid         PRIMARY KEY,
  empresa_id     uuid         NOT NULL REFERENCES empresa (id),
  usuario_id     uuid         NOT NULL,
  fecha          timestamptz  NOT NULL,
  tipo           varchar(10)  NOT NULL CHECK (tipo IN ('consulta', 'resumen')),
  consulta       text         NOT NULL,
  respuesta      text         NOT NULL,
  -- Lo que se mostró como fuente: tipo, identificador y título de cada registro.
  fuentes        jsonb        NOT NULL DEFAULT '[]',
  resultado      varchar(16)  NOT NULL
                 CHECK (resultado IN ('respondida', 'sin_informacion', 'rechazada', 'error')),
  proveedor      varchar(30)  NOT NULL,
  modelo         varchar(100) NOT NULL,
  tokens_entrada integer      NOT NULL DEFAULT 0 CHECK (tokens_entrada >= 0),
  tokens_salida  integer      NOT NULL DEFAULT 0 CHECK (tokens_salida >= 0),
  correlacion_id uuid
);
CREATE INDEX interaccion_ia_fecha ON interaccion_ia (empresa_id, fecha DESC);
CREATE INDEX interaccion_ia_usuario ON interaccion_ia (empresa_id, usuario_id, fecha DESC);
ALTER TABLE interaccion_ia ENABLE ROW LEVEL SECURITY;
ALTER TABLE interaccion_ia FORCE ROW LEVEL SECURITY;
CREATE POLICY aislamiento ON interaccion_ia USING (empresa_id = empresa_actual())
  WITH CHECK (empresa_id = empresa_actual());
GRANT SELECT, INSERT ON interaccion_ia TO nexus_app;

-- HU-045 CA2 y CA3. Cada anomalía explica su criterio y espera una revisión humana.
CREATE TABLE anomalia (
  id             uuid          PRIMARY KEY,
  empresa_id     uuid          NOT NULL REFERENCES empresa (id),
  -- Qué regla la encontró y de qué módulo es el registro: quien la ve necesita ese módulo.
  regla          varchar(40)   NOT NULL,
  modulo         varchar(20)   NOT NULL,
  entidad_tipo   varchar(20)   NOT NULL,
  entidad_id     uuid          NOT NULL,
  titulo         varchar(200)  NOT NULL,
  criterio       text          NOT NULL,
  valor          numeric(18,2) NOT NULL,
  referencia     numeric(18,2) NOT NULL,
  moneda         varchar(3),
  enlace         varchar(200)  NOT NULL,
  detectada      timestamptz   NOT NULL,
  estado         varchar(12)   NOT NULL DEFAULT 'pendiente'
                 CHECK (estado IN ('pendiente', 'confirmada', 'descartada')),
  revisada_por   uuid,
  revisada_en    timestamptz,
  nota           varchar(500),
  version        integer       NOT NULL DEFAULT 1,
  -- La misma regla no vuelve a señalar el mismo registro.
  UNIQUE (empresa_id, regla, entidad_id)
);
CREATE INDEX anomalia_estado ON anomalia (empresa_id, estado, detectada DESC);
ALTER TABLE anomalia ENABLE ROW LEVEL SECURITY;
ALTER TABLE anomalia FORCE ROW LEVEL SECURITY;
CREATE POLICY aislamiento ON anomalia USING (empresa_id = empresa_actual())
  WITH CHECK (empresa_id = empresa_actual());
GRANT SELECT, INSERT, UPDATE ON anomalia TO nexus_app;
