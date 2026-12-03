# Ticket médio e fluxo de clientes — design + plano

Data: 2026-12-03 · Módulo 2/5 · branch `feat/venda-por-setor` (empilhado)

## Intenção
O faturamento esconde a pergunta "subiu por mais clientes ou por ticket maior?".
Esta tela mostra, por loja, o **ticket médio** (venda ÷ cupons) e o **nº de clientes**
(cupons), mais itens/cupom, comparando com o **mês anterior**.

## Restrição de dados (verificado)
`superus_sales_daily_store` tem `gross_sales`, `coupon_count`, `item_quantity`,
cobre **ago/2026 → hoje** (~720 linhas, 6 lojas). **Sem base 2025** → comparação é
**vs mês anterior**, nunca anual (seria número inventado). Só ~720 linhas → agrega no
cliente, sem view nova. Sem margem.

## Desenho
- Resumo da rede: ticket médio da rede, total de clientes, variação vs mês anterior.
- Linhas por loja (ordenadas por nº de clientes): Loja · Ticket médio (+var) ·
  Clientes (+var) · Itens/cupom.
- Seletor de mês (meses fechados). Compara com o mês imediatamente anterior.
- Reusa `useAsyncData`, `money`/`percent`, estados padrão; `variacaoPercent` de
  `utils/vendaSetor.js`.

## Plano (TDD na lógica; página/serviço = wiring)
1. **Lógica** `frontend/src/utils/ticketMedio.js` + teste `tests/ticketMedio.test.mjs`
   (TDD): `rollupTicket(rows, { mesAtual, mesAnterior })` → `{ rede, lojas[] }` com
   ticket/clientes/itensCupom, equivalentes do mês anterior, variações; mês anterior
   ausente → null/"—"; clientes 0 → ticket null; ordenação por clientes desc.
   Adicionar ao script `test:insights`.
2. **Serviço + página + encaixe**: reusa `getDailyStore` (já existe) com o range dos
   dois meses; `TicketMedioPage.jsx` (+ css); rota `/ticket-medio`, item no menu,
   permissão `ticketMedio` (gerência/admin). Build + suíte verdes.

## Não-objetivos
Comparação anual (sem dado 2025); margem; nível de produto.
