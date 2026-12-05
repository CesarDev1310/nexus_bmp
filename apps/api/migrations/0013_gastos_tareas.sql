-- Up Migration
-- R2, bloque 5: gastos administrativos (HU-031 y HU-062) y tareas (HU-036).

ALTER TABLE tipo_solicitud DROP CONSTRAINT tipo_solicitud_sistema_check;
ALTER TABLE tipo_solicitud
  ADD CONSTRAINT tipo_solicitud_sistema_check CHECK (sistema IN ('compra', 'gasto'));

-- HU-031 CA1: tipos de gasto y, dentro de cada uno, sus categorías.
CREATE TABLE catalogo_gasto (
  id                 uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id         uuid         NOT NULL REFERENCES empresa (id),
  clase              varchar(10)  NOT NULL CHECK (clase IN ('tipo', 'categoria')),
  nombre             varchar(150) NOT NULL,
  tipo_id            uuid,
  activo             boolean      NOT NULL DEFAULT true,
  creado_por         uuid,
  fecha_creacion     timestamptz  NOT NULL,
  modificado_por     uuid,
  fecha_modificacion timestamptz,
  version            integer      NOT NULL DEFAULT 1,
  UNIQUE (empresa_id, id),
  FOREIGN KEY (empresa_id, tipo_id) REFERENCES catalogo_gasto (empresa_id, id),
  CHECK ((clase = 'categoria') = (tipo_id IS NOT NULL))
);
CREATE UNIQUE INDEX catalogo_gasto_nombre ON catalogo_gasto (empresa_id, clase, lower(nombre));

-- Los datos de un gasto para listar y sumar. El gasto es una solicitud del tipo del sistema:
-- su flujo, historial y comprobantes son los de ella, y esta fila se mantiene con cada cambio.
CREATE TABLE gasto (
  id                  uuid          PRIMARY KEY,
  empresa_id          uuid          NOT NULL,
  codigo              varchar(30),
  asunto              varchar(150)  NOT NULL DEFAULT '',
  solicitante_id      uuid          NOT NULL,
  area_solicitante_id uuid,
  estado              varchar(12)   NOT NULL CHECK (estado IN ('Borrador', 'En revisión',
                      'Observado', 'Aprobado', 'Rechazado', 'Anulado')),
  fecha               date,
  categoria_id        uuid,
  area_id             uuid,
  centro_costo_id     uuid,
  proveedor           varchar(150),
  numero_comprobante  varchar(150),
  importe             numeric(18,2),
  moneda              char(3),
  tipo_cambio         numeric(18,6),
  importe_base        numeric(18,2),
  fecha_creacion      timestamptz   NOT NULL,
  fecha_modificacion  timestamptz   NOT NULL,
  version             integer       NOT NULL,
  UNIQUE (empresa_id, id),
  FOREIGN KEY (empresa_id, id) REFERENCES solicitud (empresa_id, id),
  FOREIGN KEY (empresa_id, categoria_id) REFERENCES catalogo_gasto (empresa_id, id),
  FOREIGN KEY (empresa_id, area_id) REFERENCES area (empresa_id, id),
  FOREIGN KEY (empresa_id, centro_costo_id) REFERENCES centro_costo (empresa_id, id)
);
CREATE INDEX gasto_listado ON gasto (empresa_id, fecha_creacion DESC);
CREATE INDEX gasto_aprobado ON gasto (empresa_id, fecha) WHERE estado = 'Aprobado';

CREATE TABLE tarea (
  id                 uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id         uuid          NOT NULL REFERENCES empresa (id),
  titulo             varchar(150)  NOT NULL,
  descripcion        varchar(2000) NOT NULL DEFAULT '',
  prioridad          varchar(5)    NOT NULL CHECK (prioridad IN ('Baja', 'Media', 'Alta')),
  fecha_limite       date          NOT NULL,
  responsable_id     uuid,
  area_id            uuid,
  estado             varchar(12)   NOT NULL CHECK (estado IN ('Pendiente', 'En progreso',
                     'Completada', 'Cancelada')),
  entidad_tipo       varchar(10)   CHECK (entidad_tipo IN ('solicitud', 'orden')),
  entidad_id         uuid,
  completada_en      timestamptz,
  creado_por         uuid          NOT NULL,
  fecha_creacion     timestamptz   NOT NULL,
  modificado_por     uuid,
  fecha_modificacion timestamptz,
  version            integer       NOT NULL DEFAULT 1,
  UNIQUE (empresa_id, id),
  FOREIGN KEY (empresa_id, area_id) REFERENCES area (empresa_id, id),
  CHECK (responsable_id IS NOT NULL OR area_id IS NOT NULL),
  CHECK ((entidad_tipo IS NULL) = (entidad_id IS NULL))
);
CREATE INDEX tarea_listado ON tarea (empresa_id, fecha_limite);

CREATE TABLE tarea_comentario (
  id         uuid          PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid          NOT NULL,
  tarea_id   uuid          NOT NULL,
  autor_id   uuid          NOT NULL,
  texto      varchar(2000) NOT NULL,
  fecha      timestamptz   NOT NULL,
  FOREIGN KEY (empresa_id, tarea_id) REFERENCES tarea (empresa_id, id)
);
CREATE INDEX tarea_comentario_tarea ON tarea_comentario (tarea_id, fecha);

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['catalogo_gasto', 'gasto', 'tarea', 'tarea_comentario'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY aislamiento ON %I USING (empresa_id = empresa_actual()) '
      'WITH CHECK (empresa_id = empresa_actual())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO nexus_app', t);
  END LOOP;
END
$$;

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

  FOREACH t IN ARRAY ARRAY['tarea_comentario', 'tarea', 'gasto', 'catalogo_gasto',
    'enlace_documento', 'documento_version', 'documento', 'linea_orden', 'orden_compra',
    'proveedor', 'exportacion', 'notificacion', 'preferencia_aviso', 'delegacion', 'feriado',
    'idempotencia', 'correlativo', 'enlace_descarga', 'adjunto', 'solicitud_evento', 'etapa',
    'solicitud', 'centro_costo', 'flujo_version', 'tipo_version', 'tipo_solicitud',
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
