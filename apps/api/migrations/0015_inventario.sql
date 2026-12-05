-- Up Migration
-- R3, bloque 2: almacenes y productos (HU-028), movimientos y existencias (HU-029) y
-- activos con sus mantenimientos (HU-030).

CREATE TABLE almacen (
  id                 uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id         uuid         NOT NULL REFERENCES empresa (id),
  codigo             varchar(20)  NOT NULL,
  nombre             varchar(150) NOT NULL,
  ubicaciones        text[]       NOT NULL DEFAULT '{}',
  activo             boolean      NOT NULL DEFAULT true,
  creado_por         uuid         NOT NULL,
  fecha_creacion     timestamptz  NOT NULL,
  modificado_por     uuid,
  fecha_modificacion timestamptz,
  version            integer      NOT NULL DEFAULT 1,
  UNIQUE (empresa_id, id)
);
CREATE UNIQUE INDEX almacen_codigo ON almacen (empresa_id, upper(codigo));

CREATE TABLE producto (
  id                 uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id         uuid         NOT NULL REFERENCES empresa (id),
  sku                varchar(40)  NOT NULL,
  nombre             varchar(150) NOT NULL,
  categoria          varchar(150) NOT NULL DEFAULT '',
  unidad             varchar(20)  NOT NULL,
  decimales          smallint     NOT NULL CHECK (decimales BETWEEN 0 AND 3),
  activo             boolean      NOT NULL DEFAULT true,
  creado_por         uuid         NOT NULL,
  fecha_creacion     timestamptz  NOT NULL,
  modificado_por     uuid,
  fecha_modificacion timestamptz,
  version            integer      NOT NULL DEFAULT 1,
  UNIQUE (empresa_id, id)
);
CREATE UNIQUE INDEX producto_sku ON producto (empresa_id, upper(sku));

-- Una fila por producto y almacén: el saldo, sus límites y si ya se avisó que está bajo.
CREATE TABLE existencia (
  empresa_id  uuid          NOT NULL,
  producto_id uuid          NOT NULL,
  almacen_id  uuid          NOT NULL,
  cantidad    numeric(15,3) NOT NULL DEFAULT 0 CHECK (cantidad >= 0),
  minimo      numeric(15,3),
  maximo      numeric(15,3),
  alertado    boolean       NOT NULL DEFAULT false,
  PRIMARY KEY (producto_id, almacen_id),
  FOREIGN KEY (empresa_id, producto_id) REFERENCES producto (empresa_id, id),
  FOREIGN KEY (empresa_id, almacen_id) REFERENCES almacen (empresa_id, id),
  CHECK ((minimo IS NULL) = (maximo IS NULL)),
  CHECK (minimo IS NULL OR (minimo >= 0 AND minimo <= maximo))
);

-- Kardex. Solo se inserta: se corrige con el movimiento inverso (HU-029 CA4). Una
-- transferencia son dos filas con la misma operación.
CREATE TABLE movimiento (
  id              uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id      uuid          NOT NULL,
  operacion_id    uuid          NOT NULL,
  producto_id     uuid          NOT NULL,
  almacen_id      uuid          NOT NULL,
  otro_almacen_id uuid,
  tipo            varchar(14)   NOT NULL
                  CHECK (tipo IN ('entrada', 'salida', 'transferencia', 'ajuste')),
  -- Con signo: lo que sumó o restó al saldo.
  cantidad        numeric(15,3) NOT NULL CHECK (cantidad <> 0),
  saldo           numeric(15,3) NOT NULL CHECK (saldo >= 0),
  motivo          varchar(500)  NOT NULL,
  responsable_id  uuid          NOT NULL,
  revierte_id     uuid,
  fecha           timestamptz   NOT NULL,
  orden           bigint        GENERATED ALWAYS AS IDENTITY,
  FOREIGN KEY (empresa_id, producto_id) REFERENCES producto (empresa_id, id),
  FOREIGN KEY (empresa_id, almacen_id) REFERENCES almacen (empresa_id, id),
  FOREIGN KEY (empresa_id, otro_almacen_id) REFERENCES almacen (empresa_id, id)
);
CREATE INDEX movimiento_kardex ON movimiento (empresa_id, producto_id, almacen_id, orden DESC);
CREATE INDEX movimiento_operacion ON movimiento (operacion_id);
-- Una operación se revierte una sola vez, también ante peticiones simultáneas.
CREATE UNIQUE INDEX movimiento_reversion
  ON movimiento (revierte_id, producto_id, almacen_id) WHERE revierte_id IS NOT NULL;

CREATE TABLE activo (
  id                 uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id         uuid          NOT NULL REFERENCES empresa (id),
  codigo             varchar(40)   NOT NULL,
  descripcion        varchar(150)  NOT NULL,
  serie              varchar(150)  NOT NULL DEFAULT '',
  ubicacion          varchar(150)  NOT NULL DEFAULT '',
  responsable_id     uuid,
  estado             varchar(16)   NOT NULL
                     CHECK (estado IN ('Disponible', 'Asignado', 'En mantenimiento',
                                       'Dado de baja')),
  creado_por         uuid          NOT NULL,
  fecha_creacion     timestamptz   NOT NULL,
  modificado_por     uuid,
  fecha_modificacion timestamptz,
  version            integer       NOT NULL DEFAULT 1,
  UNIQUE (empresa_id, id),
  CHECK (estado <> 'Asignado' OR responsable_id IS NOT NULL),
  CHECK (estado NOT IN ('Disponible', 'Dado de baja') OR responsable_id IS NULL)
);
CREATE UNIQUE INDEX activo_codigo ON activo (empresa_id, upper(codigo));

-- Asignaciones y cambios de estado de cada activo. Solo se inserta.
CREATE TABLE activo_evento (
  id             uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id     uuid          NOT NULL,
  activo_id      uuid          NOT NULL,
  accion         varchar(20)   NOT NULL,
  estado         varchar(16)   NOT NULL,
  responsable_id uuid,
  comentario     varchar(2000) NOT NULL DEFAULT '',
  usuario_id     uuid          NOT NULL,
  fecha          timestamptz   NOT NULL,
  orden          bigint        GENERATED ALWAYS AS IDENTITY,
  FOREIGN KEY (empresa_id, activo_id) REFERENCES activo (empresa_id, id)
);
CREATE INDEX activo_evento_activo ON activo_evento (activo_id, orden);

-- HU-030 CA3: historial inmutable.
CREATE TABLE mantenimiento (
  id             uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id     uuid          NOT NULL,
  activo_id      uuid          NOT NULL,
  tipo           varchar(10)   NOT NULL CHECK (tipo IN ('preventivo', 'correctivo')),
  fecha          date          NOT NULL,
  detalle        varchar(2000) NOT NULL,
  costo          numeric(18,2) NOT NULL CHECK (costo >= 0),
  registrado_por uuid          NOT NULL,
  fecha_registro timestamptz   NOT NULL,
  FOREIGN KEY (empresa_id, activo_id) REFERENCES activo (empresa_id, id)
);
CREATE INDEX mantenimiento_activo ON mantenimiento (activo_id, fecha DESC);

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['almacen', 'producto', 'existencia', 'movimiento', 'activo',
    'activo_evento', 'mantenimiento'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY aislamiento ON %I USING (empresa_id = empresa_actual()) '
      'WITH CHECK (empresa_id = empresa_actual())', t);
  END LOOP;
END
$$;
GRANT SELECT, INSERT, UPDATE ON almacen, producto, existencia, activo TO nexus_app;
GRANT SELECT, INSERT ON movimiento, activo_evento, mantenimiento TO nexus_app;
