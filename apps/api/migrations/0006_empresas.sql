-- Up Migration
-- HU-003, HU-004 y HU-006: datos, estado, módulos y parámetros de la empresa.

ALTER TABLE empresa
  ADD COLUMN direccion           varchar(150) NOT NULL DEFAULT '',
  ADD COLUMN correo_contacto     varchar(254) NOT NULL DEFAULT '',
  ADD COLUMN telefono_contacto   varchar(16)  NOT NULL DEFAULT '',
  -- Inicio de la pausa mientras no está Activa; al reactivar se corren los plazos (D-20).
  ADD COLUMN pausada_desde       timestamptz,
  ADD COLUMN modulos             text[]       NOT NULL
             DEFAULT '{configuracion,solicitudes,documentos,reportes,auditoria}',
  ADD COLUMN formato_fecha       varchar(10)  NOT NULL DEFAULT 'DD/MM/YYYY',
  ADD COLUMN idioma              varchar(10)  NOT NULL DEFAULT 'es-PE',
  ADD COLUMN prefijo_solicitud   varchar(10)  NOT NULL DEFAULT 'SOL',
  ADD COLUMN aprobador_respaldo_id uuid,
  ADD COLUMN logo_clave          text,
  ADD COLUMN logo_tipo           varchar(20),
  ADD CONSTRAINT empresa_respaldo FOREIGN KEY (id, aprobador_respaldo_id)
             REFERENCES usuario (empresa_id, id);

-- El Superadministrador y las tareas de plataforma leen el registro de empresas, nunca sus datos
-- operativos: la excepción existe solo en esta tabla y solo para leer.
DROP POLICY aislamiento ON empresa;
CREATE POLICY aislamiento ON empresa
  USING (id = empresa_actual() OR current_setting('app.plataforma', true) = 'on')
  WITH CHECK (id = empresa_actual());

GRANT INSERT, UPDATE ON empresa, usuario TO nexus_app;
