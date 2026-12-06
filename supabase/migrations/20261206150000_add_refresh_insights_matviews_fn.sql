-- Função que reagrega as matviews de inteligência de uma vez, para o backend
-- chamar via PostgREST RPC ao fim do sync mensal (quando chega mês novo).
-- Mantém Venda por Setor (superus_sales_monthly_sector_mv) e Curva ABC / Sem giro
-- (superus_sem_giro_mv) frescas sem depender de pg_cron.
--
-- Nota: REFRESH ... CONCURRENTLY NÃO pode rodar dentro de função/transação, e o
-- PostgREST executa cada RPC numa transação. Por isso usamos REFRESH normal — as
-- matviews são pequenas (~2,2 mil linhas de setor; sem giro de 3 meses), então o
-- lock é sub-segundo e roda na janela do sync das 5h.
--
-- SECURITY DEFINER: o backend usa a service_role, mas as matviews pertencem ao
-- postgres; definer garante privilégio de refresh. search_path fixo por segurança.

CREATE OR REPLACE FUNCTION public.refresh_insights_matviews()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  REFRESH MATERIALIZED VIEW public.superus_sales_monthly_sector_mv;
  REFRESH MATERIALIZED VIEW public.superus_sem_giro_mv;
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_insights_matviews() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_insights_matviews() TO service_role;
