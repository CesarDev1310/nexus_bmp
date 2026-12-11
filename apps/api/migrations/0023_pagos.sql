-- Up Migration
-- R4, bloque 1: pasarela de pagos (HU-071). NEXUS no guarda tarjetas: la captura ocurre en el
-- entorno del proveedor y aquí solo queda una referencia que el proveedor entrega.

-- El precio de un plan. Sin precio, el plan no se paga en línea. `meses` es lo que cubre un pago.
ALTER TABLE operacion.plan
  ADD COLUMN precio numeric(12, 2) CHECK (precio >= 0),
  ADD COLUMN moneda varchar(3),
  ADD COLUMN meses  smallint NOT NULL DEFAULT 12 CHECK (meses BETWEEN 1 AND 36),
  ADD CONSTRAINT plan_precio_moneda CHECK ((precio IS NULL) = (moneda IS NULL));

ALTER TABLE suscripcion ADD COLUMN renovacion_automatica boolean NOT NULL DEFAULT false;

-- Una referencia de cobro por empresa, entregada por el proveedor. `etiqueta` es lo que muestra
-- el proveedor para reconocerla (marca y terminación); no sirve para cobrar.
CREATE TABLE metodo_pago (
  empresa_id uuid         PRIMARY KEY REFERENCES empresa (id),
  proveedor  varchar(30)  NOT NULL,
  referencia varchar(200) NOT NULL,
  etiqueta   varchar(80)  NOT NULL,
  creado_por uuid         NOT NULL,
  fecha      timestamptz  NOT NULL
);
ALTER TABLE metodo_pago ENABLE ROW LEVEL SECURITY;
ALTER TABLE metodo_pago FORCE ROW LEVEL SECURITY;
CREATE POLICY aislamiento ON metodo_pago USING (empresa_id = empresa_actual())
  WITH CHECK (empresa_id = empresa_actual());
GRANT SELECT, INSERT, UPDATE, DELETE ON metodo_pago TO nexus_app;

CREATE TABLE pago (
  id               uuid          PRIMARY KEY,
  empresa_id       uuid          NOT NULL REFERENCES empresa (id),
  suscripcion_id   uuid          NOT NULL,
  plan             varchar(150)  NOT NULL,
  monto            numeric(12, 2) NOT NULL CHECK (monto >= 0),
  moneda           varchar(3)    NOT NULL,
  meses            smallint      NOT NULL,
  origen           varchar(10)   NOT NULL CHECK (origen IN ('manual', 'automatico')),
  estado           varchar(10)   NOT NULL
                   CHECK (estado IN ('pendiente', 'pagado', 'fallido', 'expirado')),
  proveedor        varchar(30)   NOT NULL,
  sesion_externa   varchar(400),
  -- Qué fin de suscripción renueva: un ciclo solo se cobra una vez en forma automática.
  ciclo_fin        date          NOT NULL,
  guardar_metodo   boolean       NOT NULL DEFAULT false,
  intentos         smallint      NOT NULL DEFAULT 0,
  proximo_intento  timestamptz,
  primer_fallo     timestamptz,
  ultimo_error     varchar(60),
  -- La suspensión que provocó este cobro; se levanta al pagarlo.
  suspendio        boolean       NOT NULL DEFAULT false,
  creado_por       uuid          NOT NULL,
  fecha_creacion   timestamptz   NOT NULL,
  fecha_pago       timestamptz
);
CREATE INDEX pago_empresa ON pago (empresa_id, fecha_creacion DESC);
CREATE UNIQUE INDEX pago_ciclo_automatico ON pago (suscripcion_id, ciclo_fin)
  WHERE origen = 'automatico';
ALTER TABLE pago ENABLE ROW LEVEL SECURITY;
ALTER TABLE pago FORCE ROW LEVEL SECURITY;
CREATE POLICY aislamiento ON pago USING (empresa_id = empresa_actual())
  WITH CHECK (empresa_id = empresa_actual());
GRANT SELECT, INSERT, UPDATE ON pago TO nexus_app;

-- Datos de plataforma, sin RLS: el webhook llega sin sesión y hay que saber de qué empresa es.
CREATE TABLE operacion.sesion_pago (
  proveedor      varchar(30)  NOT NULL,
  sesion_externa varchar(400) NOT NULL,
  empresa_id     uuid         NOT NULL,
  pago_id        uuid         NOT NULL,
  creada         timestamptz  NOT NULL,
  PRIMARY KEY (proveedor, sesion_externa)
);
-- HU-071 CA2: un evento se procesa una sola vez, también si llega dos veces a la vez.
CREATE TABLE operacion.evento_pago (
  proveedor  varchar(30)  NOT NULL,
  evento_id  varchar(200) NOT NULL,
  tipo       varchar(40)  NOT NULL,
  empresa_id uuid         NOT NULL,
  recibido   timestamptz  NOT NULL,
  PRIMARY KEY (proveedor, evento_id)
);
GRANT SELECT, INSERT ON operacion.sesion_pago, operacion.evento_pago TO nexus_app;
