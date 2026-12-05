-- Up Migration
-- R2, bloque 2: delegación (HU-059), rutas condicionales (HU-060), calendario laboral (HU-078)
-- y preferencias de notificación (HU-064).

ALTER TABLE empresa
  ADD COLUMN dias_laborables smallint[] NOT NULL DEFAULT '{1,2,3,4,5}';

CREATE TABLE feriado (
  empresa_id uuid         NOT NULL REFERENCES empresa (id),
  fecha      date         NOT NULL,
  nombre     varchar(150) NOT NULL,
  PRIMARY KEY (empresa_id, fecha)
);

-- Los días se interpretan en la zona horaria de la empresa, ambos incluidos (HU-059 CA4).
CREATE TABLE delegacion (
  id             uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id     uuid        NOT NULL,
  titular_id     uuid        NOT NULL,
  delegado_id    uuid        NOT NULL,
  desde          date        NOT NULL,
  hasta          date        NOT NULL,
  fecha_creacion timestamptz NOT NULL,
  anulada_en     timestamptz,
  CHECK (hasta >= desde),
  CHECK (titular_id <> delegado_id),
  FOREIGN KEY (empresa_id, titular_id) REFERENCES usuario (empresa_id, id),
  FOREIGN KEY (empresa_id, delegado_id) REFERENCES usuario (empresa_id, id)
);
CREATE INDEX delegacion_vigencia ON delegacion (empresa_id, hasta) WHERE anulada_en IS NULL;

-- Solo se guarda lo que la persona cambió: sin fila, ambos canales están activos.
CREATE TABLE preferencia_aviso (
  empresa_id uuid        NOT NULL,
  usuario_id uuid        NOT NULL,
  evento     varchar(30) NOT NULL,
  interna    boolean     NOT NULL,
  correo     boolean     NOT NULL,
  PRIMARY KEY (usuario_id, evento),
  FOREIGN KEY (empresa_id, usuario_id) REFERENCES usuario (empresa_id, id)
);

ALTER TABLE flujo_version ADD COLUMN rutas jsonb NOT NULL DEFAULT '[]';
-- La ruta elegida al enviar; nulo es la ruta por defecto.
ALTER TABLE solicitud ADD COLUMN ruta integer;

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['feriado', 'delegacion', 'preferencia_aviso'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format(
      'CREATE POLICY aislamiento ON %I USING (empresa_id = empresa_actual()) '
      'WITH CHECK (empresa_id = empresa_actual())', t);
    EXECUTE format('GRANT SELECT, INSERT ON %I TO nexus_app', t);
  END LOOP;
END
$$;
GRANT DELETE ON feriado TO nexus_app;
GRANT UPDATE ON delegacion, preferencia_aviso TO nexus_app;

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

  FOREACH t IN ARRAY ARRAY['exportacion', 'notificacion', 'preferencia_aviso', 'delegacion',
    'feriado', 'idempotencia', 'correlativo', 'enlace_descarga', 'adjunto', 'solicitud_evento',
    'etapa', 'solicitud', 'flujo_version', 'tipo_version', 'tipo_solicitud',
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
