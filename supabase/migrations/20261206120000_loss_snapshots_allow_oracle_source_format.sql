-- Perdas migradas para o Oracle (NEXO_MIP): a linha de loss_period_snapshots
-- passa a ter source_format='oracle'. O CHECK antigo só permitia 'htm' (era da
-- raspagem de tela). Amplia de forma aditiva, mantendo 'htm' válido para o
-- histórico raspado. Reversível: voltar a CHECK (source_format = 'htm').
ALTER TABLE loss_period_snapshots
  DROP CONSTRAINT loss_period_snapshots_source_format_check;
ALTER TABLE loss_period_snapshots
  ADD CONSTRAINT loss_period_snapshots_source_format_check
  CHECK (source_format = ANY (ARRAY['htm'::text, 'oracle'::text]));
