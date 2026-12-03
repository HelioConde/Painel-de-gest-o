-- O seletor de mês da Curva ABC pede min/max de month_start. Sem um índice com
-- month_start como primeira coluna, "ORDER BY month_start LIMIT 1" varria ~1,14M
-- linhas (~8,8s) a cada troca de loja. Com o índice, cai para ~2ms.
-- Aplicada diretamente no projeto wlycfojxarrewhynjwcq; registrada aqui para rastro.

CREATE INDEX IF NOT EXISTS superus_sales_monthly_product_month_idx
  ON superus_sales_monthly_product (month_start);
