-- Venda por Setor como materialized view. A view superus_sales_monthly_sector
-- reagregava ~101 mil linhas de superus_sales_monthly_product a cada carga (dois
-- meses) -> ~10,4s, estourando o statement_timeout ("canceling statement due to
-- statement timeout"). O agregado tem apenas 2.229 linhas no total (24 meses),
-- então materializar derruba a consulta para ~2ms.
-- Aplicada diretamente no projeto wlycfojxarrewhynjwcq; registrada aqui para rastro.

CREATE MATERIALIZED VIEW IF NOT EXISTS superus_sales_monthly_sector_mv AS
SELECT
  store_code,
  month_start,
  sector_code,
  sector_name,
  sum(gross_sales) AS gross_sales,
  sum(quantity)    AS item_quantity
FROM superus_sales_monthly_product
GROUP BY store_code, month_start, sector_code, sector_name
WITH DATA;

-- Índice único: exigido por REFRESH MATERIALIZED VIEW CONCURRENTLY (não bloqueia leitura).
CREATE UNIQUE INDEX IF NOT EXISTS superus_sales_monthly_sector_mv_uidx
  ON superus_sales_monthly_sector_mv (store_code, month_start, sector_code, sector_name);

-- Índice de acesso da UI (filtro por mês).
CREATE INDEX IF NOT EXISTS superus_sales_monthly_sector_mv_month_idx
  ON superus_sales_monthly_sector_mv (month_start);

GRANT SELECT ON superus_sales_monthly_sector_mv TO anon, authenticated;

-- Refresh: os dados só mudam quando a sync mensal traz um mês novo, então basta
-- rodar REFRESH MATERIALIZED VIEW CONCURRENTLY public.superus_sales_monthly_sector_mv
-- junto do refresh das outras matviews (mesma decisão pendente da sem_giro).
