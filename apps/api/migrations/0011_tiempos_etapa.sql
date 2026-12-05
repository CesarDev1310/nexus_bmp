-- Up Migration
-- HU-043 CA3: los periodos de suspensión no cuentan en el tiempo de decisión de una etapa.
ALTER TABLE etapa ADD COLUMN pausado_ms bigint NOT NULL DEFAULT 0;
