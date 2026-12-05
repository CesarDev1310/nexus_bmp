-- Up Migration
-- R3, bloque 3: cotizaciones y comparación (HU-026) y recepciones de órdenes (HU-027).

CREATE TABLE cotizacion (
  id                 uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id         uuid          NOT NULL,
  solicitud_id       uuid          NOT NULL,
  proveedor_id       uuid          NOT NULL,
  estado             varchar(10)   NOT NULL CHECK (estado IN ('Solicitada', 'Recibida', 'Elegida')),
  -- Vacíos mientras el proveedor no responda.
  precio             numeric(18,2) CHECK (precio > 0),
  moneda             char(3),
  tipo_cambio        numeric(18,6),
  precio_base        numeric(18,2),
  plazo_dias         integer       CHECK (plazo_dias >= 0),
  condiciones        varchar(2000) NOT NULL DEFAULT '',
  vigente_hasta      date,
  justificacion      varchar(2000),
  solicitada_en      timestamptz   NOT NULL,
  creado_por         uuid          NOT NULL,
  fecha_creacion     timestamptz   NOT NULL,
  modificado_por     uuid,
  fecha_modificacion timestamptz,
  version            integer       NOT NULL DEFAULT 1,
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, solicitud_id, proveedor_id),
  CHECK (estado = 'Solicitada'
         OR (precio IS NOT NULL AND moneda IS NOT NULL AND precio_base IS NOT NULL
             AND plazo_dias IS NOT NULL AND vigente_hasta IS NOT NULL)),
  FOREIGN KEY (empresa_id, solicitud_id) REFERENCES solicitud (empresa_id, id),
  FOREIGN KEY (empresa_id, proveedor_id) REFERENCES proveedor (empresa_id, id)
);
-- Una sola elegida por solicitud.
CREATE UNIQUE INDEX cotizacion_elegida ON cotizacion (empresa_id, solicitud_id)
  WHERE estado = 'Elegida';

ALTER TABLE documento DROP CONSTRAINT documento_entidad_tipo_check;
ALTER TABLE documento ADD CONSTRAINT documento_entidad_tipo_check
  CHECK (entidad_tipo IN ('empresa', 'area', 'solicitud', 'orden', 'cotizacion'));

CREATE TABLE recepcion (
  id             uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id     uuid          NOT NULL,
  orden_id       uuid          NOT NULL,
  fecha          date          NOT NULL,
  observaciones  varchar(2000) NOT NULL DEFAULT '',
  registrado_por uuid          NOT NULL,
  fecha_registro timestamptz   NOT NULL,
  UNIQUE (empresa_id, id),
  FOREIGN KEY (empresa_id, orden_id) REFERENCES orden_compra (empresa_id, id)
);
CREATE INDEX recepcion_orden ON recepcion (orden_id);

CREATE TABLE recepcion_linea (
  id           uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id   uuid          NOT NULL,
  recepcion_id uuid          NOT NULL,
  -- La línea de la orden: tras emitirse ya no cambia.
  numero       integer       NOT NULL,
  cantidad     numeric(18,2) NOT NULL CHECK (cantidad > 0),
  -- Solo en bienes inventariables: lo que entró al almacén.
  producto_id  uuid,
  almacen_id   uuid,
  UNIQUE (recepcion_id, numero),
  CHECK ((producto_id IS NULL) = (almacen_id IS NULL)),
  FOREIGN KEY (empresa_id, recepcion_id) REFERENCES recepcion (empresa_id, id),
  FOREIGN KEY (empresa_id, producto_id) REFERENCES producto (empresa_id, id),
  FOREIGN KEY (empresa_id, almacen_id) REFERENCES almacen (empresa_id, id)
);

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['cotizacion', 'recepcion', 'recepcion_linea'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY aislamiento ON %I USING (empresa_id = empresa_actual()) '
      'WITH CHECK (empresa_id = empresa_actual())', t);
  END LOOP;
END
$$;
GRANT SELECT, INSERT, UPDATE ON cotizacion TO nexus_app;
-- Una recepción no se corrige ni se borra.
GRANT SELECT, INSERT ON recepcion, recepcion_linea TO nexus_app;
