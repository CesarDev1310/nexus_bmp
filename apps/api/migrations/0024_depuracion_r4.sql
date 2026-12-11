-- Up Migration
-- R4: las tablas nuevas entran en la depuración por retención (HU-080 CA3, HU-072 CA2). El orden
-- importa:
-- primero las que apuntan a otras.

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

  FOREACH t IN ARRAY ARRAY['interaccion_ia', 'anomalia', 'ia_configuracion', 'pago',
    'metodo_pago', 'evento_calendario', 'autorizacion_oficina', 'conexion_oficina',
    'entrega_webhook', 'log_integracion', 'webhook', 'credencial_api',
    'ejecucion_automatizacion', 'regla_automatizacion', 'recordatorio',
    'recordatorio_regla', 'presupuesto_evento', 'presupuesto', 'umbral_presupuesto',
    'rendicion_gasto', 'mantenimiento', 'activo_evento', 'activo', 'movimiento',
    'existencia', 'recepcion_linea', 'recepcion', 'cotizacion', 'producto', 'almacen',
    'suscripcion_historial', 'tarea_comentario', 'tarea', 'gasto', 'catalogo_gasto',
    'enlace_documento', 'documento_version', 'documento', 'linea_orden', 'orden_compra',
    'proveedor', 'exportacion', 'notificacion', 'preferencia_aviso', 'delegacion',
    'feriado', 'idempotencia', 'correlativo', 'enlace_descarga', 'adjunto',
    'solicitud_evento', 'etapa', 'solicitud', 'centro_costo', 'flujo_version',
    'tipo_version', 'tipo_solicitud', 'alerta_organizacion', 'usuario_rol', 'rol',
    'paquete_datos', 'suscripcion'] LOOP
    EXECUTE format('DELETE FROM %I WHERE empresa_id = $1', t) USING v_empresa;
  END LOOP;

  DELETE FROM operacion.sesion_pago WHERE empresa_id = v_empresa;
  DELETE FROM operacion.evento_pago WHERE empresa_id = v_empresa;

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
