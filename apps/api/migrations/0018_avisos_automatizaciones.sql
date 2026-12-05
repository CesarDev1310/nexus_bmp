-- Up Migration
-- R3, bloque 5: avisos de tareas (HU-037), recordatorios (HU-065) y automatizaciones
-- (HU-038 y HU-039).

-- El aviso ya enviado: la fecha límite y el responsable a los que se refería.
ALTER TABLE tarea
  ADD COLUMN avisada_por_vencer varchar(60),
  ADD COLUMN avisada_vencida    varchar(60);

-- Cada cuánto y cuántas veces se recuerda lo que sigue pendiente. Sin fila no se recuerda.
CREATE TABLE recordatorio_regla (
  empresa_id uuid        NOT NULL REFERENCES empresa (id),
  evento     varchar(30) NOT NULL,
  cada_horas integer     NOT NULL CHECK (cada_horas BETWEEN 1 AND 720),
  maximo     integer     NOT NULL CHECK (maximo BETWEEN 1 AND 10),
  PRIMARY KEY (empresa_id, evento)
);

CREATE TABLE recordatorio (
  empresa_id uuid         NOT NULL REFERENCES empresa (id),
  evento     varchar(30)  NOT NULL,
  clave      varchar(150) NOT NULL,
  enviados   integer      NOT NULL,
  ultimo     timestamptz  NOT NULL,
  PRIMARY KEY (empresa_id, evento, clave)
);

CREATE TABLE regla_automatizacion (
  id                 uuid         PRIMARY KEY,
  empresa_id         uuid         NOT NULL REFERENCES empresa (id),
  nombre             varchar(150) NOT NULL,
  entidad            varchar(20)  NOT NULL CHECK (entidad IN ('solicitud', 'tarea')),
  evento             varchar(20)  NOT NULL
                     CHECK (evento IN ('creacion', 'actualizacion', 'cambio_estado')),
  condiciones        jsonb        NOT NULL,
  accion             jsonb        NOT NULL,
  activa             boolean      NOT NULL DEFAULT true,
  -- La acción se ejecuta con los permisos de quien la guardó por última vez.
  autor_id           uuid         NOT NULL,
  creado_por         uuid         NOT NULL,
  fecha_creacion     timestamptz  NOT NULL,
  modificado_por     uuid,
  fecha_modificacion timestamptz,
  version            integer      NOT NULL DEFAULT 1,
  UNIQUE (empresa_id, id),
  FOREIGN KEY (empresa_id, autor_id) REFERENCES usuario (empresa_id, id)
);
CREATE UNIQUE INDEX regla_automatizacion_nombre
  ON regla_automatizacion (empresa_id, lower(nombre));

CREATE TABLE ejecucion_automatizacion (
  id              uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id      uuid         NOT NULL,
  regla_id        uuid         NOT NULL,
  -- El hecho que la disparó. HU-039 CA2: una ejecución por regla y evento.
  evento_id       varchar(150) NOT NULL,
  entidad         varchar(20)  NOT NULL,
  entidad_id      uuid         NOT NULL,
  datos           jsonb        NOT NULL,
  nivel           smallint     NOT NULL,
  estado          varchar(10)  NOT NULL
                  CHECK (estado IN ('Pendiente', 'Exitosa', 'Fallida', 'Omitida')),
  intentos        integer      NOT NULL DEFAULT 0,
  error           varchar(300),
  proximo_intento timestamptz  NOT NULL,
  creada          timestamptz  NOT NULL,
  terminada       timestamptz,
  UNIQUE (empresa_id, regla_id, evento_id),
  FOREIGN KEY (empresa_id, regla_id) REFERENCES regla_automatizacion (empresa_id, id)
);
CREATE INDEX ejecucion_pendiente ON ejecucion_automatizacion (empresa_id, proximo_intento)
  WHERE estado = 'Pendiente';
CREATE INDEX ejecucion_reciente ON ejecucion_automatizacion (empresa_id, creada DESC);

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['recordatorio_regla', 'recordatorio', 'regla_automatizacion',
    'ejecucion_automatizacion'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY aislamiento ON %I USING (empresa_id = empresa_actual()) '
      'WITH CHECK (empresa_id = empresa_actual())', t);
  END LOOP;
END
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON recordatorio_regla TO nexus_app;
GRANT SELECT, INSERT, UPDATE ON recordatorio, regla_automatizacion, ejecucion_automatizacion
  TO nexus_app;

CREATE INDEX correo_empresa ON cola.correo (empresa_id, creado_en DESC);
