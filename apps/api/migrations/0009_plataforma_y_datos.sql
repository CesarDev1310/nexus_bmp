-- Up Migration
-- R2, bloque 1: suscripciones (HU-007), consulta de auditoría (HU-011, 067, 047), datos
-- personales (HU-073), entrega y depuración de datos de una empresa (HU-080).

-- D-21: lo anonimizable es la IP y el detalle. El evento sigue siendo de solo inserción.
GRANT UPDATE (ip, detalle) ON auditoria_contexto TO nexus_app;
CREATE INDEX auditoria_evento_usuario ON auditoria_evento (empresa_id, usuario_id, fecha DESC);
CREATE INDEX auditoria_evento_entidad ON auditoria_evento (empresa_id, entidad, entidad_id);

ALTER TABLE usuario ADD COLUMN anonimizado_en timestamptz;

ALTER TABLE empresa
  ADD COLUMN contacto_cambiado_en timestamptz,
  ADD COLUMN desactivada_en       timestamptz,
  ADD COLUMN depurada_en          timestamptz;

-- Las ya desactivadas cuentan desde su pausa. RLS exige contexto también al migrar.
DO $$
DECLARE
  e record;
BEGIN
  PERFORM set_config('app.plataforma', 'on', true);
  FOR e IN SELECT id FROM empresa WHERE estado = 'Desactivada' LOOP
    PERFORM set_config('app.empresa_id', e.id::text, true);
    UPDATE empresa SET desactivada_en = coalesce(pausada_desde, now()) WHERE id = e.id;
  END LOOP;
  PERFORM set_config('app.plataforma', '', true);
  PERFORM set_config('app.empresa_id', '', true);
END
$$;

-- HU-007. Activa, Por vencer y Vencida salen de las fechas; solo se guarda lo decidido.
CREATE TABLE suscripcion (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id         uuid         NOT NULL REFERENCES empresa (id),
  plan               varchar(150) NOT NULL,
  inicio             date         NOT NULL,
  fin                date         NOT NULL,
  situacion          varchar(10)  CHECK (situacion IN ('Suspendida', 'Cancelada')),
  creado_por         uuid,
  fecha_creacion     timestamptz  NOT NULL DEFAULT now(),
  modificado_por     uuid,
  fecha_modificacion timestamptz,
  version            integer      NOT NULL DEFAULT 1,
  CHECK (fin > inicio)
);
-- CA2: una sola suscripción vigente por empresa.
CREATE UNIQUE INDEX suscripcion_vigente ON suscripcion (empresa_id)
  WHERE situacion IS DISTINCT FROM 'Cancelada';

-- HU-080. La clave del paquete nunca se guarda.
CREATE TABLE paquete_datos (
  id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id            uuid         NOT NULL REFERENCES empresa (id),
  correo                varchar(254) NOT NULL,
  telefono              varchar(16)  NOT NULL,
  solicitud_recibida_en timestamptz  NOT NULL,
  llamada_confirmada_en timestamptz  NOT NULL,
  verificado_por        uuid         NOT NULL,
  estado                varchar(10)  NOT NULL
                        CHECK (estado IN ('Pendiente', 'Lista', 'Fallida', 'Vencida', 'Anulada')),
  intentos              integer      NOT NULL DEFAULT 0,
  reservada_hasta       timestamptz,
  clave_archivo         text,
  token_hash            bytea        UNIQUE,
  expira_en             timestamptz,
  fecha_creacion        timestamptz  NOT NULL
);

-- El proceso en segundo plano y el enlace público necesitan localizar la empresa.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['suscripcion', 'paquete_datos'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY aislamiento ON %I USING (empresa_id = empresa_actual() '
      'OR current_setting(''app.plataforma'', true) = ''on'') '
      'WITH CHECK (empresa_id = empresa_actual())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO nexus_app', t);
  END LOOP;
END
$$;

-- Datos de plataforma, sin empresa (HU-005 CA8).
CREATE TABLE operacion.aviso_plataforma (
  id           uuid         PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id   uuid         NOT NULL,
  empresa_id   uuid,
  titulo       varchar(200) NOT NULL,
  clave_evento varchar(200) NOT NULL,
  creada       timestamptz  NOT NULL,
  leida_en     timestamptz,
  UNIQUE (usuario_id, clave_evento)
);
-- HU-080 CA3 y D-19.
CREATE TABLE operacion.politica_retencion (
  unica          boolean PRIMARY KEY DEFAULT true CHECK (unica),
  anios          integer NOT NULL CHECK (anios BETWEEN 1 AND 20),
  modificado_por uuid
);
INSERT INTO operacion.politica_retencion (anios) VALUES (5);
GRANT SELECT, INSERT, UPDATE ON operacion.aviso_plataforma TO nexus_app;
GRANT SELECT, UPDATE ON operacion.politica_retencion TO nexus_app;

-- HU-073: la cuenta deja de identificar a la persona y no puede volver a usarse.
CREATE FUNCTION identidad.anonimizar_cuenta(p_usuario uuid)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
BEGIN
  UPDATE identidad.cuenta c
  SET correo = 'anonimizado-' || p_usuario || '@anonimizado.invalid', password_hash = NULL,
      estado = 'Inactivo', intentos_fallidos = 0, bloqueado_hasta = NULL
  WHERE c.usuario_id = p_usuario AND c.empresa_id = identidad.empresa_contexto();
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  DELETE FROM identidad.factor_mfa WHERE usuario_id = p_usuario;
  DELETE FROM identidad.codigo_recuperacion WHERE usuario_id = p_usuario;
  DELETE FROM identidad.token_cuenta WHERE usuario_id = p_usuario;
  DELETE FROM identidad.sesion WHERE usuario_id = p_usuario;
  RETURN true;
END
$$;
REVOKE ALL ON FUNCTION identidad.anonimizar_cuenta(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION identidad.anonimizar_cuenta(uuid) TO nexus_app;

-- HU-080 CA3: borra los datos operativos de la empresa en contexto cuando venció su retención.
-- La aplicación no tiene DELETE sobre esas tablas; solo puede pedir esto, y solo procede para una
-- empresa desactivada. Se conservan la empresa, los identificadores y los eventos de auditoría.
-- Cada migración que agregue tablas operativas debe sumarlas aquí.
CREATE FUNCTION depurar_empresa(p_ahora timestamptz)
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

  FOREACH t IN ARRAY ARRAY['exportacion', 'notificacion', 'idempotencia', 'correlativo',
    'enlace_descarga', 'adjunto', 'solicitud_evento', 'etapa', 'solicitud', 'flujo_version',
    'tipo_version', 'tipo_solicitud', 'alerta_organizacion', 'usuario_rol', 'rol',
    'paquete_datos', 'suscripcion'] LOOP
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
REVOKE ALL ON FUNCTION depurar_empresa(timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION depurar_empresa(timestamptz) TO nexus_app;

-- La exportación en segundo plano sirve a varios módulos (HU-047, HU-082 a HU-084).
ALTER TABLE exportacion ADD COLUMN origen varchar(40) NOT NULL DEFAULT 'solicitudes';
ALTER TABLE exportacion ALTER COLUMN origen DROP DEFAULT;
