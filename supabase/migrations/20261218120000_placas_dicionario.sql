-- Dicionário aprendido do Cartaz Rápido (placas): tipos compostos e marcas.
-- NÃO aplicar sem o aval do Hélio (escrita de produção).

create table if not exists public.placas_dicionario (
  id uuid primary key default gen_random_uuid(),
  categoria text not null check (categoria in ('tipo', 'marca')),
  chave text not null,
  exibicao text not null,
  confirmacoes integer not null default 1,
  loja text,
  atualizado_em timestamptz not null default now(),
  unique (categoria, chave)
);

alter table public.placas_dicionario enable row level security;

-- Usuários autenticados leem e aprendem (o Painel exige login).
create policy placas_dicionario_select on public.placas_dicionario
  for select to authenticated using (true);
create policy placas_dicionario_insert on public.placas_dicionario
  for insert to authenticated with check (true);
create policy placas_dicionario_update on public.placas_dicionario
  for update to authenticated using (true) with check (true);

-- Upsert com incremento do contador de confirmações.
create or replace function public.placas_aprender(
  p_categoria text,
  p_chave text,
  p_exibicao text,
  p_loja text default null
) returns void
language sql
security invoker
as $$
  insert into public.placas_dicionario (categoria, chave, exibicao, loja)
  values (p_categoria, p_chave, p_exibicao, p_loja)
  on conflict (categoria, chave) do update
    set confirmacoes = public.placas_dicionario.confirmacoes + 1,
        exibicao = excluded.exibicao,
        atualizado_em = now();
$$;

grant execute on function public.placas_aprender(text, text, text, text) to authenticated;
