-- Up Migration
-- R3, bloque 4: rendiciones de gastos (HU-032), presupuestos y desviaciones (HU-033) y
-- vencimiento de documentos (HU-035).

-- La rendición es una solicitud de un tipo de la plataforma, como el gasto y la compra.
ALTER TABLE tipo_solicitud DROP CONSTRAINT tipo_solicitud_sistema_check;
ALTER TABLE tipo_solicitud
  ADD CONSTRAINT tipo_solicitud_sistema_check CHECK (sistema IN ('compra', 'gasto', 'rendicion'));

-- Qué gastos tiene cada rendición. Solo uno activo por gasto (HU-032 CA2).
CREATE TABLE rendicion_gasto (
  empresa_id   uuid    NOT NULL,
  rendicion_id uuid    NOT NULL,
  gasto_id     uuid    NOT NULL,
  activa       boolean NOT NULL DEFAULT true,
  PRIMARY KEY (rendicion_id, gasto_id),
  FOREIGN KEY (empresa_id, rendicion_id) REFERENCES solicitud (empresa_id, id),
  FOREIGN KEY (empresa_id, gasto_id) REFERENCES solicitud (empresa_id, id)
);
CREATE UNIQUE INDEX rendicion_gasto_unico ON rendicion_gasto (empresa_id, gasto_id) WHERE activa;

CREATE TABLE presupuesto (
  id                 uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id         uuid          NOT NULL,
  -- Un año (`2026`) o un mes (`2026-12`).
  periodo            varchar(7)    NOT NULL CHECK (periodo ~ '^\d{4}(-(0[1-9]|1[0-2]))?$'),
  area_id            uuid          NOT NULL,
  categoria_id       uuid          NOT NULL,
  monto              numeric(18,2) NOT NULL CHECK (monto >= 0),
  estado             varchar(12)   NOT NULL
                     CHECK (estado IN ('Borrador', 'Aprobado', 'Reemplazado')),
  -- Umbrales ya avisados: una alerta por cruce (CA3).
  alertados          integer[]     NOT NULL DEFAULT '{}',
  creado_por         uuid          NOT NULL,
  fecha_creacion     timestamptz   NOT NULL,
  aprobado_por       uuid,
  aprobado_en        timestamptz,
  modificado_por     uuid,
  fecha_modificacion timestamptz,
  version            integer       NOT NULL DEFAULT 1,
  UNIQUE (empresa_id, id),
  FOREIGN KEY (empresa_id, area_id) REFERENCES area (empresa_id, id),
  FOREIGN KEY (empresa_id, categoria_id) REFERENCES catalogo_gasto (empresa_id, id)
);
-- Sin duplicados: a lo sumo uno vigente y uno en preparación por periodo, área y categoría.
CREATE UNIQUE INDEX presupuesto_unico ON presupuesto (empresa_id, periodo, area_id, categoria_id,
  estado) WHERE estado <> 'Reemplazado';

CREATE TABLE presupuesto_evento (
  id             bigint        GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  empresa_id     uuid          NOT NULL,
  presupuesto_id uuid          NOT NULL,
  accion         varchar(20)   NOT NULL
                 CHECK (accion IN ('creacion', 'modificacion', 'aprobacion', 'reemplazo')),
  monto          numeric(18,2) NOT NULL,
  usuario_id     uuid          NOT NULL,
  fecha          timestamptz   NOT NULL,
  FOREIGN KEY (empresa_id, presupuesto_id) REFERENCES presupuesto (empresa_id, id)
);
CREATE INDEX presupuesto_evento_presupuesto ON presupuesto_evento (presupuesto_id, id);

-- Los porcentajes que avisan. Sin filas rigen 80 y 100.
CREATE TABLE umbral_presupuesto (
  empresa_id uuid    NOT NULL REFERENCES empresa (id),
  porcentaje integer NOT NULL CHECK (porcentaje BETWEEN 1 AND 1000),
  PRIMARY KEY (empresa_id, porcentaje)
);

ALTER TABLE documento
  ADD COLUMN vence_el             date,
  ADD COLUMN anticipacion_dias    integer NOT NULL DEFAULT 30
             CHECK (anticipacion_dias BETWEEN 0 AND 365),
  ADD COLUMN responsables         uuid[]  NOT NULL DEFAULT '{}',
  ADD COLUMN avisado_anticipacion boolean NOT NULL DEFAULT false,
  ADD COLUMN avisado_vencido      boolean NOT NULL DEFAULT false;
CREATE INDEX documento_vencimiento ON documento (empresa_id, vence_el)
  WHERE vence_el IS NOT NULL AND NOT avisado_vencido;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['rendicion_gasto', 'presupuesto', 'presupuesto_evento',
    'umbral_presupuesto'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY aislamiento ON %I USING (empresa_id = empresa_actual()) '
      'WITH CHECK (empresa_id = empresa_actual())', t);
  END LOOP;
END
$$;
GRANT SELECT, INSERT, UPDATE ON rendicion_gasto, presupuesto TO nexus_app;
GRANT DELETE ON rendicion_gasto, umbral_presupuesto TO nexus_app;
GRANT SELECT, INSERT ON presupuesto_evento, umbral_presupuesto TO nexus_app;
