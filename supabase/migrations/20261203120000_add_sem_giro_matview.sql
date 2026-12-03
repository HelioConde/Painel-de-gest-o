-- Sem giro como materialized view (consulta ~3ms em vez de ~1,6s da view
-- superus_sem_giro, que refazia um self-join de 3 meses sobre ~1,14M linhas a
-- cada request). Dados de meses fechados, então um refresh periódico sobra.
-- Aplicada diretamente no projeto wlycfojxarrewhynjwcq; registrada aqui para rastro.

CREATE MATERIALIZED VIEW IF NOT EXISTS superus_sem_giro_mv AS
WITH refs AS (
  SELECT DISTINCT store_code, month_start AS ref
  FROM superus_sales_monthly_product
), base AS (
  SELECT r.store_code,
         r.ref,
         p.product_code,
         max(p.product_name) AS product_name,
         max(p.sector_name)  AS sector_name,
         count(DISTINCT p.month_start) AS meses_ativos,
         sum(p.gross_sales)  AS venda_3m
  FROM refs r
  JOIN superus_sales_monthly_product p
    ON p.store_code = r.store_code
   AND p.month_start >= (r.ref - '3 mons'::interval)
   AND p.month_start <  r.ref
  GROUP BY r.store_code, r.ref, p.product_code
)
SELECT b.store_code,
       b.ref AS month_start,
       b.product_code,
       b.product_name,
       b.sector_name,
       b.meses_ativos,
       b.venda_3m,
       (b.venda_3m / 3.0) AS venda_media_mes
FROM base b
WHERE b.meses_ativos = 3
  AND NOT EXISTS (
    SELECT 1 FROM superus_sales_monthly_product n
    WHERE n.store_code = b.store_code
      AND n.month_start = b.ref
      AND n.product_code = b.product_code
  )
WITH DATA;

-- Índice único: exigido por REFRESH MATERIALIZED VIEW CONCURRENTLY (não bloqueia leitura).
CREATE UNIQUE INDEX IF NOT EXISTS superus_sem_giro_mv_pk
  ON superus_sem_giro_mv (store_code, month_start, product_code);

-- Índice de acesso da UI (filtro por loja+mês, ordenado por venda média).
CREATE INDEX IF NOT EXISTS superus_sem_giro_mv_lookup_idx
  ON superus_sem_giro_mv (store_code, month_start, venda_media_mes DESC);

GRANT SELECT ON superus_sem_giro_mv TO anon, authenticated;

-- Refresh automático (requer pg_cron habilitado):
--   CREATE EXTENSION IF NOT EXISTS pg_cron;
--   SELECT cron.schedule('refresh-superus-sem-giro-mv', '7 * * * *',
--     $$REFRESH MATERIALIZED VIEW CONCURRENTLY public.superus_sem_giro_mv$$);
