-- Up Migration
-- HU-052, HU-053, HU-086 y las operaciones de cuenta de HU-008, HU-010 y HU-054.
-- El Superadministrador es una identidad sin empresa (D-06).

ALTER TABLE identidad.cuenta
  DROP CONSTRAINT cuenta_usuario_id_fkey,
  ALTER COLUMN empresa_id DROP NOT NULL,
  ALTER COLUMN usuario_id SET DEFAULT gen_random_uuid(),
  ADD COLUMN nombres varchar(150),
  ADD COLUMN apellidos varchar(150),
  ADD COLUMN mfa_obligatorio boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT cuenta_plataforma CHECK ((empresa_id IS NULL) = (nombres IS NOT NULL));
ALTER TABLE identidad.sesion ALTER COLUMN empresa_id DROP NOT NULL;

CREATE TABLE identidad.factor_mfa (
  usuario_id      uuid PRIMARY KEY REFERENCES identidad.cuenta (usuario_id) ON DELETE CASCADE,
  secreto_cifrado bytea       NOT NULL,
  creado_en       timestamptz NOT NULL,
  activado_en     timestamptz,
  ultimo_paso     bigint      NOT NULL DEFAULT 0
);

CREATE TABLE identidad.codigo_recuperacion (
  usuario_id uuid  NOT NULL REFERENCES identidad.cuenta (usuario_id) ON DELETE CASCADE,
  hash       bytea NOT NULL,
  usado_en   timestamptz,
  PRIMARY KEY (usuario_id, hash)
);

CREATE TABLE identidad.token_cuenta (
  hash       bytea PRIMARY KEY,
  usuario_id uuid        NOT NULL REFERENCES identidad.cuenta (usuario_id) ON DELETE CASCADE,
  tipo       varchar(20) NOT NULL
             CHECK (tipo IN ('recuperacion', 'invitacion', 'desafio_mfa')),
  creado_en  timestamptz NOT NULL,
  expira_en  timestamptz NOT NULL,
  usado_en   timestamptz
);
CREATE INDEX token_cuenta_usuario ON identidad.token_cuenta (usuario_id, tipo);

CREATE TABLE identidad.recuperacion_plataforma (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id  uuid         NOT NULL REFERENCES identidad.cuenta (usuario_id),
  operaciones varchar(150) NOT NULL,
  seguridad   varchar(150) NOT NULL,
  motivo      varchar(500) NOT NULL,
  fecha       timestamptz  NOT NULL
);

CREATE FUNCTION identidad.empresa_contexto() RETURNS uuid
LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('app.empresa_id', true), '')::uuid $$;

-- Ingreso y sesión -------------------------------------------------------------------------

DROP FUNCTION identidad.buscar_cuenta(text);
CREATE FUNCTION identidad.buscar_cuenta(p_correo text)
RETURNS TABLE (usuario_id uuid, empresa_id uuid, password_hash text, estado text,
               bloqueado_hasta timestamptz, mfa_activo boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
  SELECT c.usuario_id, c.empresa_id, c.password_hash, c.estado::text, c.bloqueado_hasta,
         EXISTS (SELECT 1 FROM identidad.factor_mfa f
                 WHERE f.usuario_id = c.usuario_id AND f.activado_en IS NOT NULL)
  FROM identidad.cuenta c
  WHERE c.correo_normalizado = lower(p_correo)
$$;

CREATE FUNCTION identidad.cuenta_por_id(p_usuario uuid)
RETURNS TABLE (usuario_id uuid, empresa_id uuid, password_hash text, estado text,
               bloqueado_hasta timestamptz, mfa_activo boolean, mfa_obligatorio boolean,
               correo text, nombres text, apellidos text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
  SELECT c.usuario_id, c.empresa_id, c.password_hash, c.estado::text, c.bloqueado_hasta,
         EXISTS (SELECT 1 FROM identidad.factor_mfa f
                 WHERE f.usuario_id = c.usuario_id AND f.activado_en IS NOT NULL),
         c.mfa_obligatorio, c.correo::text, c.nombres::text, c.apellidos::text
  FROM identidad.cuenta c
  WHERE c.usuario_id = p_usuario
$$;

DROP FUNCTION identidad.validar_acceso(bytea, timestamptz, boolean, integer);
CREATE FUNCTION identidad.validar_acceso(p_acceso bytea, p_ahora timestamptz,
                                         p_actividad boolean, p_inactividad_seg integer)
RETURNS TABLE (sesion_id uuid, usuario_id uuid, empresa_id uuid,
               ultima_actividad timestamptz, expira_en timestamptz, mfa_pendiente boolean)
LANGUAGE sql SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
  UPDATE identidad.sesion s
  SET ultima_actividad = CASE WHEN p_actividad
                              THEN greatest(s.ultima_actividad, p_ahora)
                              ELSE s.ultima_actividad END
  FROM identidad.token_acceso t, identidad.cuenta c
  WHERE t.hash = p_acceso
    AND s.id = t.sesion_id
    AND c.usuario_id = s.usuario_id
    AND c.estado = 'Activo'
    AND s.revocada_en IS NULL
    AND p_ahora < t.expira_en
    AND p_ahora < s.expira_en
    AND p_ahora < s.ultima_actividad + make_interval(secs => p_inactividad_seg)
  RETURNING s.id, s.usuario_id, s.empresa_id, s.ultima_actividad, s.expira_en,
            c.mfa_obligatorio AND NOT EXISTS (
              SELECT 1 FROM identidad.factor_mfa f
              WHERE f.usuario_id = c.usuario_id AND f.activado_en IS NOT NULL)
$$;

CREATE FUNCTION identidad.revocar_sesiones(p_usuario uuid, p_ahora timestamptz,
                                           p_motivo text, p_excepto uuid)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
  UPDATE identidad.sesion s SET revocada_en = p_ahora, motivo_revocacion = p_motivo
  WHERE s.usuario_id = p_usuario AND s.revocada_en IS NULL
    AND s.id IS DISTINCT FROM p_excepto
$$;

-- HU-004 CA2: al suspender o desactivar una empresa se cierran todas sus sesiones.
CREATE FUNCTION identidad.revocar_sesiones_empresa(p_ahora timestamptz, p_motivo text)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
  UPDATE identidad.sesion s SET revocada_en = p_ahora, motivo_revocacion = p_motivo
  WHERE s.empresa_id = identidad.empresa_contexto() AND s.revocada_en IS NULL
$$;

-- Tokens de un solo uso --------------------------------------------------------------------

CREATE FUNCTION identidad.emitir_token(p_usuario uuid, p_tipo text, p_hash bytea,
                                       p_ahora timestamptz, p_duracion_seg integer)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
BEGIN
  -- Uno vigente por usuario y tipo: el nuevo invalida los anteriores.
  PERFORM 1 FROM identidad.cuenta c WHERE c.usuario_id = p_usuario FOR UPDATE;
  UPDATE identidad.token_cuenta t SET usado_en = p_ahora
  WHERE t.usuario_id = p_usuario AND t.tipo = p_tipo AND t.usado_en IS NULL;
  INSERT INTO identidad.token_cuenta (hash, usuario_id, tipo, creado_en, expira_en)
  VALUES (p_hash, p_usuario, p_tipo, p_ahora,
          p_ahora + make_interval(secs => p_duracion_seg));
END
$$;

CREATE FUNCTION identidad.ver_token(p_hash bytea, p_tipo text, p_ahora timestamptz)
RETURNS TABLE (usuario_id uuid, empresa_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
  SELECT c.usuario_id, c.empresa_id
  FROM identidad.token_cuenta t JOIN identidad.cuenta c ON c.usuario_id = t.usuario_id
  WHERE t.hash = p_hash AND t.tipo = p_tipo AND t.usado_en IS NULL AND p_ahora < t.expira_en
$$;

CREATE FUNCTION identidad.consumir_token(p_hash bytea, p_tipo text, p_ahora timestamptz)
RETURNS TABLE (usuario_id uuid, empresa_id uuid)
LANGUAGE sql SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
  UPDATE identidad.token_cuenta t SET usado_en = p_ahora
  FROM identidad.cuenta c
  WHERE c.usuario_id = t.usuario_id
    AND t.hash = p_hash AND t.tipo = p_tipo AND t.usado_en IS NULL AND p_ahora < t.expira_en
  RETURNING c.usuario_id, c.empresa_id
$$;

-- Contraseñas ------------------------------------------------------------------------------

-- Restablecer también levanta el bloqueo temporal (D-08).
CREATE FUNCTION identidad.establecer_password(p_usuario uuid, p_hash text)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
  UPDATE identidad.cuenta c
  SET password_hash = p_hash, intentos_fallidos = 0, bloqueado_hasta = NULL
  WHERE c.usuario_id = p_usuario
$$;

CREATE FUNCTION identidad.activar_cuenta(p_usuario uuid, p_hash text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
BEGIN
  UPDATE identidad.cuenta c
  SET password_hash = p_hash, estado = 'Activo', intentos_fallidos = 0, bloqueado_hasta = NULL
  WHERE c.usuario_id = p_usuario AND c.estado = 'Invitado';
  RETURN FOUND;
END
$$;

-- Segundo factor ---------------------------------------------------------------------------

CREATE FUNCTION identidad.factor_de(p_usuario uuid)
RETURNS TABLE (secreto_cifrado bytea, activo boolean, ultimo_paso bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
  SELECT f.secreto_cifrado, f.activado_en IS NOT NULL, f.ultimo_paso
  FROM identidad.factor_mfa f WHERE f.usuario_id = p_usuario
$$;

-- Devuelve false si ya hay un factor activo (no se reemplaza sin restablecerlo).
CREATE FUNCTION identidad.preparar_factor(p_usuario uuid, p_secreto bytea, p_ahora timestamptz)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
BEGIN
  INSERT INTO identidad.factor_mfa (usuario_id, secreto_cifrado, creado_en)
  VALUES (p_usuario, p_secreto, p_ahora)
  ON CONFLICT (usuario_id) DO UPDATE
    SET secreto_cifrado = excluded.secreto_cifrado, creado_en = excluded.creado_en
    WHERE factor_mfa.activado_en IS NULL;
  RETURN FOUND;
END
$$;

CREATE FUNCTION identidad.activar_factor(p_usuario uuid, p_paso bigint, p_ahora timestamptz,
                                         p_codigos bytea[])
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
BEGIN
  UPDATE identidad.factor_mfa f SET activado_en = p_ahora, ultimo_paso = p_paso
  WHERE f.usuario_id = p_usuario AND f.activado_en IS NULL;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  DELETE FROM identidad.codigo_recuperacion r WHERE r.usuario_id = p_usuario;
  INSERT INTO identidad.codigo_recuperacion (usuario_id, hash)
  SELECT p_usuario, unnest(p_codigos);
  RETURN true;
END
$$;

-- Un paso TOTP se acepta una sola vez (HU-053 CA3).
CREATE FUNCTION identidad.usar_paso(p_usuario uuid, p_paso bigint)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
BEGIN
  UPDATE identidad.factor_mfa f SET ultimo_paso = p_paso
  WHERE f.usuario_id = p_usuario AND f.ultimo_paso < p_paso;
  RETURN FOUND;
END
$$;

CREATE FUNCTION identidad.usar_codigo(p_usuario uuid, p_hash bytea, p_ahora timestamptz)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
BEGIN
  UPDATE identidad.codigo_recuperacion r SET usado_en = p_ahora
  WHERE r.usuario_id = p_usuario AND r.hash = p_hash AND r.usado_en IS NULL;
  RETURN FOUND;
END
$$;

CREATE FUNCTION identidad.eliminar_factor(p_usuario uuid)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
  DELETE FROM identidad.codigo_recuperacion r WHERE r.usuario_id = p_usuario;
  DELETE FROM identidad.factor_mfa f WHERE f.usuario_id = p_usuario;
$$;

-- Cuentas de la empresa en contexto --------------------------------------------------------

CREATE FUNCTION identidad.crear_cuenta_invitada(p_usuario uuid, p_correo text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
BEGIN
  INSERT INTO identidad.cuenta (usuario_id, empresa_id, correo, estado)
  VALUES (p_usuario, identidad.empresa_contexto(), p_correo, 'Invitado')
  ON CONFLICT (correo_normalizado) DO NOTHING;
  RETURN FOUND;
END
$$;

CREATE FUNCTION identidad.cuentas_empresa()
RETURNS TABLE (usuario_id uuid, correo text, estado text, bloqueado_hasta timestamptz,
               mfa_activo boolean, mfa_obligatorio boolean, tiene_password boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
  SELECT c.usuario_id, c.correo::text, c.estado::text, c.bloqueado_hasta,
         EXISTS (SELECT 1 FROM identidad.factor_mfa f
                 WHERE f.usuario_id = c.usuario_id AND f.activado_en IS NOT NULL),
         c.mfa_obligatorio, c.password_hash IS NOT NULL
  FROM identidad.cuenta c
  WHERE c.empresa_id = identidad.empresa_contexto()
$$;

-- El llamador valida la transición; aquí solo se limita a la empresa en contexto.
CREATE FUNCTION identidad.cambiar_estado(p_usuario uuid, p_estado text)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
BEGIN
  UPDATE identidad.cuenta c
  SET estado = p_estado, intentos_fallidos = 0, bloqueado_hasta = NULL
  WHERE c.usuario_id = p_usuario AND c.empresa_id = identidad.empresa_contexto();
  IF FOUND AND p_estado IN ('Inactivo', 'Bloqueado') THEN
    -- Los enlaces pendientes dejan de servir.
    UPDATE identidad.token_cuenta t SET usado_en = t.creado_en
    WHERE t.usuario_id = p_usuario AND t.usado_en IS NULL;
  END IF;
  RETURN FOUND;
END
$$;

CREATE FUNCTION identidad.cambiar_mfa_obligatorio(p_usuario uuid, p_valor boolean)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
  UPDATE identidad.cuenta c SET mfa_obligatorio = p_valor
  WHERE c.usuario_id = p_usuario AND c.empresa_id = identidad.empresa_contexto()
$$;

-- Plataforma -------------------------------------------------------------------------------

-- HU-086 CA1 y CA2. Resultado: 'creada', 'reemitir', 'existente', 'en_curso' u 'otro_correo'.
CREATE FUNCTION identidad.instalar_superadmin(p_correo text, p_nombres text, p_apellidos text)
RETURNS TABLE (resultado text, usuario_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v record;
  v_id uuid;
BEGIN
  IF NOT pg_try_advisory_xact_lock(hashtext('identidad.superadmin')) THEN
    RETURN QUERY SELECT 'en_curso'::text, NULL::uuid;
    RETURN;
  END IF;

  SELECT c.usuario_id, c.estado, c.correo_normalizado INTO v
  FROM identidad.cuenta c WHERE c.empresa_id IS NULL
  ORDER BY (c.estado = 'Invitado') LIMIT 1;

  IF FOUND THEN
    IF v.estado <> 'Invitado' THEN
      RETURN QUERY SELECT 'existente'::text, NULL::uuid;
    ELSIF v.correo_normalizado <> lower(p_correo) THEN
      RETURN QUERY SELECT 'otro_correo'::text, NULL::uuid;
    ELSE
      RETURN QUERY SELECT 'reemitir'::text, v.usuario_id;
    END IF;
    RETURN;
  END IF;

  INSERT INTO identidad.cuenta (correo, estado, nombres, apellidos, mfa_obligatorio)
  VALUES (p_correo, 'Invitado', p_nombres, p_apellidos, true)
  RETURNING cuenta.usuario_id INTO v_id;
  RETURN QUERY SELECT 'creada'::text, v_id;
END
$$;

-- Devuelve NULL si el correo ya está en uso.
CREATE FUNCTION identidad.crear_superadmin(p_correo text, p_nombres text, p_apellidos text)
RETURNS uuid
LANGUAGE sql SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
  INSERT INTO identidad.cuenta (correo, estado, nombres, apellidos, mfa_obligatorio)
  VALUES (p_correo, 'Invitado', p_nombres, p_apellidos, true)
  ON CONFLICT (correo_normalizado) DO NOTHING
  RETURNING usuario_id
$$;

CREATE FUNCTION identidad.listar_superadmins()
RETURNS TABLE (usuario_id uuid, correo text, nombres text, apellidos text, estado text,
               mfa_activo boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
  SELECT c.usuario_id, c.correo::text, c.nombres::text, c.apellidos::text, c.estado::text,
         EXISTS (SELECT 1 FROM identidad.factor_mfa f
                 WHERE f.usuario_id = c.usuario_id AND f.activado_en IS NOT NULL)
  FROM identidad.cuenta c WHERE c.empresa_id IS NULL
  ORDER BY c.correo_normalizado
$$;

-- HU-086 CA5 y CA8. Resultado: 'ok', 'no_encontrado', 'transicion' o 'minimo'.
CREATE FUNCTION identidad.estado_superadmin(p_usuario uuid, p_estado text, p_ahora timestamptz)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
DECLARE
  v_actual text;
  v_password text;
BEGIN
  -- Serializa los cambios: dos bajas simultáneas no pueden dejar menos de dos.
  PERFORM pg_advisory_xact_lock(hashtext('identidad.superadmin'));
  SELECT c.estado, c.password_hash INTO v_actual, v_password
  FROM identidad.cuenta c WHERE c.usuario_id = p_usuario AND c.empresa_id IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    RETURN 'no_encontrado';
  END IF;

  IF NOT ((v_actual = 'Activo' AND p_estado IN ('Inactivo', 'Bloqueado'))
       OR (v_actual = 'Bloqueado' AND p_estado IN ('Activo', 'Inactivo'))
       OR (v_actual = 'Inactivo' AND p_estado = 'Activo' AND v_password IS NOT NULL)
       OR (v_actual = 'Invitado' AND p_estado = 'Inactivo')) THEN
    RETURN 'transicion';
  END IF;

  IF v_actual = 'Activo'
     AND (SELECT count(*) FROM identidad.cuenta c
          WHERE c.empresa_id IS NULL AND c.estado = 'Activo') <= 2 THEN
    RETURN 'minimo';
  END IF;

  UPDATE identidad.cuenta c
  SET estado = p_estado, intentos_fallidos = 0, bloqueado_hasta = NULL
  WHERE c.usuario_id = p_usuario;
  IF p_estado <> 'Activo' THEN
    UPDATE identidad.sesion s SET revocada_en = p_ahora, motivo_revocacion = 'plataforma'
    WHERE s.usuario_id = p_usuario AND s.revocada_en IS NULL;
    UPDATE identidad.token_cuenta t SET usado_en = p_ahora
    WHERE t.usuario_id = p_usuario AND t.usado_en IS NULL;
  END IF;
  RETURN 'ok';
END
$$;

CREATE FUNCTION identidad.registrar_recuperacion(p_usuario uuid, p_operaciones text,
                                                 p_seguridad text, p_motivo text,
                                                 p_ahora timestamptz)
RETURNS uuid
LANGUAGE sql SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
  INSERT INTO identidad.recuperacion_plataforma (usuario_id, operaciones, seguridad, motivo, fecha)
  VALUES (p_usuario, p_operaciones, p_seguridad, p_motivo, p_ahora)
  RETURNING id
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA identidad FROM PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA identidad TO nexus_app;

-- HU-046 con D-21: motivos y valores anteriores y nuevos viven en el almacén anonimizable.
ALTER TABLE auditoria_contexto ADD COLUMN detalle jsonb;
ALTER TABLE auditoria_contexto_plataforma ADD COLUMN detalle jsonb;
