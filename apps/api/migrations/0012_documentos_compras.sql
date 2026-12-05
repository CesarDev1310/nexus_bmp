-- Up Migration
-- R2, bloque 4: repositorio documental (HU-063), centros de costo (HU-061), proveedores
-- (HU-023), solicitudes de compra (HU-024) y órdenes de compra (HU-025).

ALTER TABLE empresa
  ADD COLUMN prefijo_orden      varchar(10)  NOT NULL DEFAULT 'OC',
  ADD COLUMN tolerancia_ordenes numeric(5,2) NOT NULL DEFAULT 0
             CHECK (tolerancia_ordenes BETWEEN 0 AND 100);

CREATE TABLE centro_costo (
  id                 uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id         uuid         NOT NULL REFERENCES empresa (id),
  codigo             varchar(20)  NOT NULL,
  nombre             varchar(150) NOT NULL,
  area_id            uuid         NOT NULL,
  activo             boolean      NOT NULL DEFAULT true,
  creado_por         uuid,
  fecha_creacion     timestamptz  NOT NULL,
  modificado_por     uuid,
  fecha_modificacion timestamptz,
  version            integer      NOT NULL DEFAULT 1,
  UNIQUE (empresa_id, id),
  FOREIGN KEY (empresa_id, area_id) REFERENCES area (empresa_id, id)
);
CREATE UNIQUE INDEX centro_costo_codigo ON centro_costo (empresa_id, lower(codigo));

-- Un tipo del sistema tiene formulario fijo; la empresa solo define su flujo.
ALTER TABLE tipo_solicitud ADD COLUMN sistema varchar(10) CHECK (sistema IN ('compra'));
CREATE UNIQUE INDEX tipo_solicitud_sistema ON tipo_solicitud (empresa_id, sistema)
  WHERE sistema IS NOT NULL;
ALTER TABLE solicitud
  ADD COLUMN centro_costo_id uuid,
  ADD FOREIGN KEY (empresa_id, centro_costo_id) REFERENCES centro_costo (empresa_id, id);

CREATE TABLE proveedor (
  id                 uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id         uuid         NOT NULL REFERENCES empresa (id),
  razon_social       varchar(150) NOT NULL,
  identificador      varchar(20)  NOT NULL,
  pais               char(2)      NOT NULL,
  rubro              varchar(150) NOT NULL,
  contacto_nombre    varchar(150) NOT NULL,
  contacto_correo    varchar(254) NOT NULL,
  contacto_telefono  varchar(16)  NOT NULL,
  condiciones_pago   varchar(150) NOT NULL,
  -- Cifrada con la clave de la aplicación; a la vista solo sus últimos dígitos.
  cuenta_cifrada     bytea,
  cuenta_final       varchar(4),
  activo             boolean      NOT NULL DEFAULT true,
  creado_por         uuid,
  fecha_creacion     timestamptz  NOT NULL,
  modificado_por     uuid,
  fecha_modificacion timestamptz,
  version            integer      NOT NULL DEFAULT 1,
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, pais, identificador)
);

CREATE TABLE orden_compra (
  id                 uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id         uuid          NOT NULL,
  codigo             varchar(30)   NOT NULL,
  solicitud_id       uuid          NOT NULL,
  proveedor_id       uuid          NOT NULL,
  estado             varchar(30)   NOT NULL CHECK (estado IN ('Borrador', 'Emitida',
                     'Recibida parcial', 'Recibida completa', 'Anulada',
                     'Cerrada con saldo pendiente')),
  moneda             char(3)       NOT NULL,
  tipo_cambio        numeric(18,6),
  total              numeric(18,2) NOT NULL,
  total_base         numeric(18,2) NOT NULL,
  observaciones      varchar(2000) NOT NULL DEFAULT '',
  motivo             varchar(2000),
  emitida_en         timestamptz,
  creado_por         uuid          NOT NULL,
  fecha_creacion     timestamptz   NOT NULL,
  modificado_por     uuid,
  fecha_modificacion timestamptz,
  version            integer       NOT NULL DEFAULT 1,
  UNIQUE (empresa_id, id),
  UNIQUE (empresa_id, codigo),
  FOREIGN KEY (empresa_id, solicitud_id) REFERENCES solicitud (empresa_id, id),
  FOREIGN KEY (empresa_id, proveedor_id) REFERENCES proveedor (empresa_id, id)
);
CREATE INDEX orden_compra_solicitud ON orden_compra (empresa_id, solicitud_id);

CREATE TABLE linea_orden (
  id              uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id      uuid          NOT NULL,
  orden_id        uuid          NOT NULL,
  linea_solicitud varchar(36)   NOT NULL,
  numero          integer       NOT NULL,
  clase           varchar(10)   NOT NULL CHECK (clase IN ('bien', 'servicio')),
  descripcion     varchar(2000) NOT NULL,
  unidad          varchar(30)   NOT NULL,
  cantidad        numeric(18,2) NOT NULL CHECK (cantidad > 0),
  precio          numeric(18,2) NOT NULL CHECK (precio >= 0),
  tasa            numeric(5,2)  NOT NULL CHECK (tasa BETWEEN 0 AND 100),
  recibida        numeric(18,2) NOT NULL DEFAULT 0,
  FOREIGN KEY (empresa_id, orden_id) REFERENCES orden_compra (empresa_id, id)
);
CREATE INDEX linea_orden_orden ON linea_orden (orden_id);

CREATE TABLE documento (
  id                 uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id         uuid         NOT NULL REFERENCES empresa (id),
  nombre             varchar(150) NOT NULL,
  categoria          varchar(60)  NOT NULL,
  etiquetas          text[]       NOT NULL DEFAULT '{}',
  entidad_tipo       varchar(10)  NOT NULL
                     CHECK (entidad_tipo IN ('empresa', 'area', 'solicitud', 'orden')),
  entidad_id         uuid         NOT NULL,
  -- El área de la entidad: decide el alcance "área".
  area_id            uuid,
  sensible           boolean      NOT NULL DEFAULT false,
  estado             varchar(10)  NOT NULL DEFAULT 'Activo'
                     CHECK (estado IN ('Activo', 'Eliminado')),
  creado_por         uuid         NOT NULL,
  fecha_creacion     timestamptz  NOT NULL,
  modificado_por     uuid,
  fecha_modificacion timestamptz,
  version            integer      NOT NULL DEFAULT 1,
  UNIQUE (empresa_id, id)
);
CREATE INDEX documento_entidad ON documento (empresa_id, entidad_tipo, entidad_id);

CREATE TABLE documento_version (
  id               uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id       uuid         NOT NULL,
  documento_id     uuid         NOT NULL,
  numero           integer      NOT NULL,
  nombre_archivo   varchar(150) NOT NULL,
  tipo             varchar(100) NOT NULL,
  tamano           integer      NOT NULL CHECK (tamano BETWEEN 1 AND 10485760),
  clave            text         NOT NULL,
  sha256           char(64)     NOT NULL,
  analisis         varchar(10)  NOT NULL CHECK (analisis IN ('Pendiente', 'Limpio', 'Infectado')),
  intentos         integer      NOT NULL DEFAULT 0,
  proximo_analisis timestamptz  NOT NULL,
  autor_id         uuid         NOT NULL,
  fecha_creacion   timestamptz  NOT NULL,
  UNIQUE (empresa_id, id),
  UNIQUE (documento_id, numero),
  FOREIGN KEY (empresa_id, documento_id) REFERENCES documento (empresa_id, id)
);
CREATE INDEX documento_version_pendiente ON documento_version (proximo_analisis)
  WHERE analisis = 'Pendiente';

CREATE TABLE enlace_documento (
  hash       bytea       PRIMARY KEY,
  empresa_id uuid        NOT NULL,
  version_id uuid        NOT NULL,
  usuario_id uuid        NOT NULL,
  expira_en  timestamptz NOT NULL,
  FOREIGN KEY (empresa_id, version_id) REFERENCES documento_version (empresa_id, id)
);

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['centro_costo', 'proveedor', 'orden_compra', 'linea_orden',
                           'documento', 'documento_version', 'enlace_documento'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    -- El análisis antimalware necesita saber qué empresas tienen versiones pendientes.
    IF t = 'documento_version' THEN
      EXECUTE format(
        'CREATE POLICY aislamiento ON %I USING (empresa_id = empresa_actual() '
        'OR current_setting(''app.plataforma'', true) = ''on'') '
        'WITH CHECK (empresa_id = empresa_actual())', t);
    ELSE
      EXECUTE format(
        'CREATE POLICY aislamiento ON %I USING (empresa_id = empresa_actual()) '
        'WITH CHECK (empresa_id = empresa_actual())', t);
    END IF;
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO nexus_app', t);
  END LOOP;
END
$$;
GRANT DELETE ON centro_costo, linea_orden TO nexus_app;

-- HU-080 CA3: la depuración alcanza también las tablas de esta migración.
CREATE OR REPLACE FUNCTION depurar_empresa(p_ahora timestamptz)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, identidad, pg_temp
AS $$
DECLARE
  v_empresa uuid := empresa_actual();
  v_anios integer;
  v_usuario uuid;
  t text;
BEGIN
  SELECT anios INTO v_anios FROM operacion.politica_retencion;
  PERFORM 1 FROM empresa e
    WHERE e.id = v_empresa AND e.estado = 'Desactivada' AND e.depurada_en IS NULL
      AND e.desactivada_en + make_interval(years => v_anios) <= p_ahora
    FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  FOREACH t IN ARRAY ARRAY['enlace_documento', 'documento_version', 'documento',
    'linea_orden', 'orden_compra', 'proveedor', 'exportacion', 'notificacion', 'preferencia_aviso', 'delegacion',
    'feriado', 'idempotencia', 'correlativo', 'enlace_descarga', 'adjunto', 'solicitud_evento',
    'etapa', 'solicitud', 'centro_costo', 'flujo_version', 'tipo_version', 'tipo_solicitud',
    'alerta_organizacion', 'usuario_rol', 'rol', 'paquete_datos', 'suscripcion'] LOOP
    EXECUTE format('DELETE FROM %I WHERE empresa_id = $1', t) USING v_empresa;
  END LOOP;

  UPDATE empresa
  SET direccion = '', correo_contacto = '', telefono_contacto = '', aprobador_respaldo_id = NULL,
      logo_clave = NULL, logo_tipo = NULL, depurada_en = p_ahora
  WHERE id = v_empresa;

  UPDATE usuario
  SET nombres = 'Usuario', apellidos = 'anonimizado', area_id = NULL, cargo_id = NULL,
      anonimizado_en = coalesce(anonimizado_en, p_ahora)
  WHERE empresa_id = v_empresa;
  DELETE FROM area WHERE empresa_id = v_empresa;
  DELETE FROM cargo WHERE empresa_id = v_empresa;

  FOR v_usuario IN SELECT id FROM usuario WHERE empresa_id = v_empresa LOOP
    PERFORM identidad.anonimizar_cuenta(v_usuario);
  END LOOP;

  UPDATE auditoria_contexto SET ip = NULL, detalle = NULL WHERE empresa_id = v_empresa;
  -- La bandeja de correo guarda direcciones y textos de la empresa.
  UPDATE cola.correo
  SET destinatario = 'anonimizado', asunto = 'Depurado', cuerpo = NULL,
      estado = CASE WHEN estado = 'Pendiente' THEN 'Omitido' ELSE estado END
  WHERE empresa_id = v_empresa;
  RETURN true;
END
$$;
