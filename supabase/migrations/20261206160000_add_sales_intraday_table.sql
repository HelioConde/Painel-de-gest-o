-- Captura intraday para a futura "previsão de fechamento do dia".
--
-- O Oracle do SUPERUS carimba toda venda do dia em 00:00 (não guarda a hora),
-- então a curva "quanto % do dia já vendeu até agora" só pode ser construída
-- observando o acumulado ao longo do dia. O backend grava aqui, a cada ciclo do
-- real-time (~5 min), uma leitura APPEND-ONLY por loja: venda acumulada de HOJE
-- + o horário real da captura. Nada é sobrescrito — a série é a matéria-prima da
-- curva, que será montada depois, com dado maduro.
--
-- Mesma política de acesso das demais tabelas de venda (admin/gerência leem;
-- service_role grava). O frontend ainda não lê esta tabela (fase posterior).

create table if not exists public.superus_sales_intraday (
  id bigint generated always as identity primary key,
  captured_at timestamptz not null default now(),
  business_date date not null,
  store_code text not null check (store_code in ('307','212','600','120','033','018')),
  gross_sales numeric(18,2) not null default 0,
  item_quantity numeric(18,3) not null default 0,
  coupon_count integer not null default 0
);

-- Índice da curva: leitura por loja/dia na ordem do relógio.
create index if not exists superus_sales_intraday_curve_idx
  on public.superus_sales_intraday (store_code, business_date, captured_at);

alter table public.superus_sales_intraday enable row level security;
revoke all on public.superus_sales_intraday from public, anon, authenticated;
grant select on public.superus_sales_intraday to authenticated;
grant all on public.superus_sales_intraday to service_role;
drop policy if exists "venda intraday visivel" on public.superus_sales_intraday;
create policy "venda intraday visivel"
on public.superus_sales_intraday for select to authenticated
using (
  (select public.current_user_role()) = 'admin'
  or (select public.current_user_role()) = 'gerencia'
);

notify pgrst, 'reload schema';
