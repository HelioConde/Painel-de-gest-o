-- Consultor de vendas ao vivo: agregados de venda vindos direto do Oracle do
-- SUPERUS (sincronizados pelo backend no PC da loja) e lidos pelo frontend via
-- Supabase. Não altera os snapshots existentes (superus_period_snapshots).
--
-- Marcador de venda no Oracle: PRODUTOS_MOVIMENTO.FLAG = 'V'.
-- store_code segue o padrão do Painel (6 lojas); o sync mapeia a LOJA do Oracle.

-- 1) Total por loja/dia: cartões, gráfico do período e comparação de dias.
create table if not exists public.superus_sales_daily_store (
  store_code text not null check (store_code in ('307','212','600','120','033','018')),
  sales_date date not null,
  gross_sales numeric(18,2) not null default 0,
  net_cost numeric(18,2) not null default 0,
  gross_profit numeric(18,2) not null default 0,
  item_quantity numeric(18,3) not null default 0,
  coupon_count integer not null default 0,
  synced_at timestamptz not null default now(),
  primary key (store_code, sales_date)
);
create index if not exists superus_sales_daily_store_date_idx
  on public.superus_sales_daily_store (sales_date, store_code);
alter table public.superus_sales_daily_store enable row level security;
revoke all on public.superus_sales_daily_store from public, anon, authenticated;
grant select on public.superus_sales_daily_store to authenticated;
grant all on public.superus_sales_daily_store to service_role;
drop policy if exists "vendas diarias loja visiveis" on public.superus_sales_daily_store;
create policy "vendas diarias loja visiveis"
on public.superus_sales_daily_store for select to authenticated
using (
  (select public.current_user_role()) = 'admin'
  or (select public.current_user_role()) = 'gerencia'
);

-- 2) Por loja/dia/setor: "o que mais vendeu" por setor, com histórico leve.
create table if not exists public.superus_sales_daily_sector (
  store_code text not null check (store_code in ('307','212','600','120','033','018')),
  sales_date date not null,
  sector_code integer not null,
  sector_name text not null default '',
  gross_sales numeric(18,2) not null default 0,
  gross_profit numeric(18,2) not null default 0,
  item_quantity numeric(18,3) not null default 0,
  synced_at timestamptz not null default now(),
  primary key (store_code, sales_date, sector_code)
);
create index if not exists superus_sales_daily_sector_date_idx
  on public.superus_sales_daily_sector (sales_date, store_code);
alter table public.superus_sales_daily_sector enable row level security;
revoke all on public.superus_sales_daily_sector from public, anon, authenticated;
grant select on public.superus_sales_daily_sector to authenticated;
grant all on public.superus_sales_daily_sector to service_role;
drop policy if exists "vendas diarias setor visiveis" on public.superus_sales_daily_sector;
create policy "vendas diarias setor visiveis"
on public.superus_sales_daily_sector for select to authenticated
using (
  (select public.current_user_role()) = 'admin'
  or (select public.current_user_role()) = 'gerencia'
);

-- 3) Por loja/mês/produto (de RESUMO_MENSAL_VENDAS): ranking de produtos, busca
--    por nome e comparação de meses, incluindo venda em promoção.
create table if not exists public.superus_sales_monthly_product (
  store_code text not null check (store_code in ('307','212','600','120','033','018')),
  month_start date not null,
  product_code bigint not null,
  product_name text not null default '',
  sector_code integer not null default 0,
  sector_name text not null default '',
  quantity numeric(18,3) not null default 0,
  gross_sales numeric(18,2) not null default 0,
  gross_profit numeric(18,2) not null default 0,
  promo_quantity numeric(18,3) not null default 0,
  promo_sales numeric(18,2) not null default 0,
  synced_at timestamptz not null default now(),
  primary key (store_code, month_start, product_code)
);
create index if not exists superus_sales_monthly_product_rank_idx
  on public.superus_sales_monthly_product (store_code, month_start, gross_sales desc);
create index if not exists superus_sales_monthly_product_name_idx
  on public.superus_sales_monthly_product (lower(product_name));
alter table public.superus_sales_monthly_product enable row level security;
revoke all on public.superus_sales_monthly_product from public, anon, authenticated;
grant select on public.superus_sales_monthly_product to authenticated;
grant all on public.superus_sales_monthly_product to service_role;
drop policy if exists "vendas mensais produto visiveis" on public.superus_sales_monthly_product;
create policy "vendas mensais produto visiveis"
on public.superus_sales_monthly_product for select to authenticated
using (
  (select public.current_user_role()) = 'admin'
  or (select public.current_user_role()) = 'gerencia'
);

notify pgrst, 'reload schema';
