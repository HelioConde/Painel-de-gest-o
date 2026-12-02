-- Venda em Tempo Real: permite snapshot_type = 'REALTIME' em
-- superus_period_snapshots. Sem isto o upsert do sync de tempo real falha
-- com check_violation (23514). Apenas amplia os valores aceitos; nao altera
-- linhas existentes.

ALTER TABLE superus_period_snapshots
  DROP CONSTRAINT IF EXISTS superus_period_snapshots_snapshot_type_check;

ALTER TABLE superus_period_snapshots
  ADD CONSTRAINT superus_period_snapshots_snapshot_type_check
  CHECK (snapshot_type = ANY (ARRAY['DAILY'::text, 'MONTHLY'::text, 'EVENT'::text, 'REALTIME'::text]));
