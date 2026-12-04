-- Up Migration
-- HU-001 y HU-005 CA7: las tablas usadas antes de conocer la empresa quedan fuera del filtro
-- por empresa. El rol de la aplicación no tiene permisos sobre ellas: solo ejecuta funciones.
-- La hora llega como parámetro (reloj de la aplicación).

CREATE SCHEMA identidad;

CREATE TABLE identidad.cuenta (
  usuario_id         uuid PRIMARY KEY REFERENCES public.usuario (id),
  empresa_id         uuid         NOT NULL REFERENCES public.empresa (id),
  correo             varchar(254) NOT NULL,
  correo_normalizado varchar(254) GENERATED ALWAYS AS (lower(correo)) STORED UNIQUE,
  password_hash      text,
  estado             varchar(10)  NOT NULL
                     CHECK (estado IN ('Invitado', 'Activo', 'Inactivo', 'Bloqueado')),
  intentos_fallidos  integer      NOT NULL DEFAULT 0,
  bloqueado_hasta    timestamptz,
  FOREIGN KEY (empresa_id, usuario_id) REFERENCES public.usuario (empresa_id, id)
);

CREATE TABLE identidad.sesion (
  id                uuid PRIMARY KEY,
  usuario_id        uuid        NOT NULL REFERENCES identidad.cuenta (usuario_id),
  empresa_id        uuid        NOT NULL,
  creada_en         timestamptz NOT NULL,
  ultima_actividad  timestamptz NOT NULL,
  expira_en         timestamptz NOT NULL,
  revocada_en       timestamptz,
  motivo_revocacion varchar(30)
);
CREATE INDEX sesion_usuario ON identidad.sesion (usuario_id);

CREATE TABLE identidad.token_acceso (
  hash       bytea PRIMARY KEY,
  sesion_id  uuid        NOT NULL REFERENCES identidad.sesion (id) ON DELETE CASCADE,
  expira_en  timestamptz NOT NULL
);

CREATE TABLE identidad.token_refresco (
  hash       bytea PRIMARY KEY,
  sesion_id  uuid        NOT NULL REFERENCES identidad.sesion (id) ON DELETE CASCADE,
  creado_en  timestamptz NOT NULL,
  rotado_en  timestamptz
);

-- Registro deslizante para los límites de la sección 2.2, compartido entre instancias.
CREATE TABLE identidad.peticion (
  clave    varchar(100) NOT NULL,
  instante timestamptz  NOT NULL
);
CREATE INDEX peticion_clave ON identidad.peticion (clave, instante);

CREATE FUNCTION identidad.buscar_cuenta(p_correo text)
RETURNS TABLE (usuario_id uuid, empresa_id uuid, password_hash text, estado text,
               bloqueado_hasta timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
  SELECT c.usuario_id, c.empresa_id, c.password_hash, c.estado::text, c.bloqueado_hasta
  FROM identidad.cuenta c
  WHERE c.correo_normalizado = lower(p_correo)
$$;

CREATE FUNCTION identidad.correo_de(p_usuario uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
  SELECT c.correo::text FROM identidad.cuenta c
  WHERE c.usuario_id = p_usuario
    AND c.empresa_id = nullif(current_setting('app.empresa_id', true), '')::uuid
$$;

-- Devuelve true si este fallo activó el bloqueo temporal.
CREATE FUNCTION identidad.registrar_fallo(p_usuario uuid, p_ahora timestamptz,
                                          p_maximo integer, p_bloqueo_seg integer)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
DECLARE
  v_intentos integer;
  v_hasta    timestamptz;
BEGIN
  SELECT c.intentos_fallidos, c.bloqueado_hasta INTO v_intentos, v_hasta
  FROM identidad.cuenta c WHERE c.usuario_id = p_usuario FOR UPDATE;

  IF NOT FOUND OR (v_hasta IS NOT NULL AND p_ahora < v_hasta) THEN
    RETURN false;
  END IF;

  v_intentos := v_intentos + 1;
  IF v_intentos >= p_maximo THEN
    UPDATE identidad.cuenta c
    SET intentos_fallidos = 0, bloqueado_hasta = p_ahora + make_interval(secs => p_bloqueo_seg)
    WHERE c.usuario_id = p_usuario;
    RETURN true;
  END IF;

  UPDATE identidad.cuenta c SET intentos_fallidos = v_intentos, bloqueado_hasta = NULL
  WHERE c.usuario_id = p_usuario;
  RETURN false;
END
$$;

-- Devuelve false si la cuenta quedó bloqueada entretanto (intentos en paralelo).
CREATE FUNCTION identidad.registrar_exito(p_usuario uuid, p_ahora timestamptz)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
BEGIN
  UPDATE identidad.cuenta c SET intentos_fallidos = 0, bloqueado_hasta = NULL
  WHERE c.usuario_id = p_usuario
    AND c.estado = 'Activo'
    AND (c.bloqueado_hasta IS NULL OR p_ahora >= c.bloqueado_hasta);
  RETURN FOUND;
END
$$;

CREATE FUNCTION identidad.crear_sesion(p_sesion uuid, p_usuario uuid, p_ahora timestamptz,
                                       p_duracion_seg integer, p_acceso bytea,
                                       p_acceso_seg integer, p_refresco bytea)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
BEGIN
  INSERT INTO identidad.sesion (id, usuario_id, empresa_id, creada_en, ultima_actividad, expira_en)
  SELECT p_sesion, c.usuario_id, c.empresa_id, p_ahora, p_ahora,
         p_ahora + make_interval(secs => p_duracion_seg)
  FROM identidad.cuenta c WHERE c.usuario_id = p_usuario AND c.estado = 'Activo';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cuenta no activa';
  END IF;

  INSERT INTO identidad.token_acceso (hash, sesion_id, expira_en)
  VALUES (p_acceso, p_sesion, p_ahora + make_interval(secs => p_acceso_seg));
  INSERT INTO identidad.token_refresco (hash, sesion_id, creado_en)
  VALUES (p_refresco, p_sesion, p_ahora);
END
$$;

-- Valida el token de acceso. Solo las acciones de la persona renuevan la actividad (D-07).
CREATE FUNCTION identidad.validar_acceso(p_acceso bytea, p_ahora timestamptz,
                                         p_actividad boolean, p_inactividad_seg integer)
RETURNS TABLE (sesion_id uuid, usuario_id uuid, empresa_id uuid,
               ultima_actividad timestamptz, expira_en timestamptz)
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
  RETURNING s.id, s.usuario_id, s.empresa_id, s.ultima_actividad, s.expira_en
$$;

-- Rotación del token de refresco. Resultado: 'ok', 'invalido' o 'reutilizado'.
CREATE FUNCTION identidad.rotar_refresco(p_refresco bytea, p_ahora timestamptz,
                                         p_gracia_seg integer, p_inactividad_seg integer,
                                         p_nuevo_acceso bytea, p_acceso_seg integer,
                                         p_nuevo_refresco bytea)
RETURNS TABLE (resultado text, sesion_id uuid, usuario_id uuid, empresa_id uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
#variable_conflict use_column
DECLARE
  v record;
BEGIN
  SELECT s.id, s.usuario_id, s.empresa_id, s.ultima_actividad, s.expira_en, s.revocada_en,
         t.rotado_en, c.estado
  INTO v
  FROM identidad.token_refresco t
  JOIN identidad.sesion s ON s.id = t.sesion_id
  JOIN identidad.cuenta c ON c.usuario_id = s.usuario_id
  WHERE t.hash = p_refresco
  FOR UPDATE OF s, t;

  IF NOT FOUND
     OR v.revocada_en IS NOT NULL
     OR v.estado <> 'Activo'
     OR p_ahora >= v.expira_en
     OR p_ahora >= v.ultima_actividad + make_interval(secs => p_inactividad_seg) THEN
    RETURN QUERY SELECT 'invalido'::text, NULL::uuid, NULL::uuid, NULL::uuid;
    RETURN;
  END IF;

  IF v.rotado_en IS NOT NULL
     AND p_ahora > v.rotado_en + make_interval(secs => p_gracia_seg) THEN
    UPDATE identidad.sesion s SET revocada_en = p_ahora, motivo_revocacion = 'reutilizacion'
    WHERE s.id = v.id;
    RETURN QUERY SELECT 'reutilizado'::text, v.id, v.usuario_id, v.empresa_id;
    RETURN;
  END IF;

  UPDATE identidad.token_refresco t SET rotado_en = p_ahora
  WHERE t.hash = p_refresco AND t.rotado_en IS NULL;

  DELETE FROM identidad.token_acceso a WHERE a.sesion_id = v.id AND a.expira_en <= p_ahora;
  INSERT INTO identidad.token_acceso (hash, sesion_id, expira_en)
  VALUES (p_nuevo_acceso, v.id, p_ahora + make_interval(secs => p_acceso_seg));
  INSERT INTO identidad.token_refresco (hash, sesion_id, creado_en)
  VALUES (p_nuevo_refresco, v.id, p_ahora);

  RETURN QUERY SELECT 'ok'::text, v.id, v.usuario_id, v.empresa_id;
END
$$;

-- Cierra la sesión a la que pertenece cualquiera de los dos tokens.
CREATE FUNCTION identidad.cerrar_sesion(p_acceso bytea, p_refresco bytea, p_ahora timestamptz)
RETURNS TABLE (sesion_id uuid, usuario_id uuid, empresa_id uuid)
LANGUAGE sql SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
  UPDATE identidad.sesion s SET revocada_en = p_ahora, motivo_revocacion = 'cierre'
  WHERE s.revocada_en IS NULL
    AND s.id IN (
      SELECT a.sesion_id FROM identidad.token_acceso a WHERE a.hash = p_acceso
      UNION
      SELECT r.sesion_id FROM identidad.token_refresco r WHERE r.hash = p_refresco
    )
  RETURNING s.id, s.usuario_id, s.empresa_id
$$;

CREATE FUNCTION identidad.consumir_cupo(p_clave text, p_ahora timestamptz,
                                        p_ventana_seg integer, p_limite integer)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = identidad, pg_temp
AS $$
DECLARE
  v_usadas integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(p_clave, 0));
  DELETE FROM identidad.peticion p
  WHERE p.clave = p_clave AND p.instante <= p_ahora - make_interval(secs => p_ventana_seg);
  SELECT count(*) INTO v_usadas FROM identidad.peticion p WHERE p.clave = p_clave;
  IF v_usadas >= p_limite THEN
    RETURN false;
  END IF;
  INSERT INTO identidad.peticion (clave, instante) VALUES (p_clave, p_ahora);
  RETURN true;
END
$$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA identidad FROM PUBLIC;
GRANT USAGE ON SCHEMA identidad TO nexus_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA identidad TO nexus_app;
