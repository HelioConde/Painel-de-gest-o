# Curva ABC / Sem giro — Design + Plano

> Módulo 3 dos 5. Executado inline na branch `feat/venda-por-setor` (TDD + review final).

**Objetivo:** dar ao gestor duas leituras de produto por loja: a **Curva ABC**
(quais poucos produtos concentram o faturamento) e o **Sem giro** (produtos que
vendiam de forma constante e pararam de vender — ruptura ou desativação).

**Restrição de dado:** `superus_sales_monthly_product` tem ~7,6 mil produtos por
loja-mês (1,1 M linhas no total). Puxar isso pro navegador estoura o teto de
linhas do PostgREST e é lento. Então o peso fica em **views server-side** (como
no módulo 1), que já entregam conjuntos pequenos. **Nunca** usar `gross_profit`
(margem vetada).

## Decisões de produto (validadas em SQL na loja 307, nov/2026)

- **Curva ABC** por loja + mês fechado. Classificação clássica sobre `gross_sales`:
  A até 80% acumulado, B até 95%, C o resto. Validado: A=1001 (80%), B=2561 (15%),
  C=4094 (5%). A tela mostra o resumo das 3 classes (nº de produtos + % da venda)
  e a tabela dos top produtos A (os que puxam o faturamento), com classe e % acumulado.
- **Sem giro** por loja + mês. Definição acionável: produto presente nos **3 meses
  anteriores ao mês de referência** (giro constante) e **ausente** no mês de
  referência. Validado: 545 produtos, R$218 mil/3m parados; topo coerente
  (FILEZINHO LEVO R$14,5k/mês, LEITE MARAJOARA R$5k/mês…). A tela mostra total de
  produtos, dinheiro/mês parado e a lista ordenada pela venda média mensal, com setor.
- Comparação vs **ano passado** não entra aqui (foco é concentração e ruptura no
  período, não variação anual).

## Views (migrations Supabase, `security_invoker = true`, grant anon+authenticated)

1. `superus_product_abc` — ranqueia por (store, month) com janela: `pct_acum` e
   `classe` A/B/C por produto. Cliente filtra store+month e pega top N por venda.
2. `superus_product_abc_resumo` — agrupa a anterior por (store, month, classe):
   `produtos`, `venda`, `pct_venda`. ~3 linhas por loja-mês (PostgREST não agrega,
   por isso a view faz o group by).
3. `superus_sem_giro` — por (store, month_start = mês de referência): produtos com
   `meses_ativos = 3` nos 3 meses anteriores e sem linha no mês de referência;
   colunas `venda_3m`, `venda_media_mes`, `product_name`, `sector_name`.

Cada view é verificada reproduzindo os números já validados acima.

## Camada cliente

- `services/liveSales.js`: `getProductAbcResumo({store, month})`,
  `getProductAbcTop({store, month, limit})`, `getSemGiro({store, month, limit})`,
  e `getMonthlyProductRange()` (min/max de `month_start`) p/ o seletor.
- `utils/curvaAbc.js` (lógica pura, com testes `node --test`): `montarResumoAbc(rows)`
  → objeto `{ A, B, C, totalProdutos, totalVenda }` a partir das linhas do resumo,
  tolerando classe ausente; `totalSemGiro(rows)` → `{ produtos, vendaMesParado }`.
- `pages/CurvaAbcPage.jsx` (+ css): seletor de loja + mês fechado, duas abas
  (Curva ABC / Sem giro), reusa `useAsyncData`, `money`, `percent`, `States`.
- Encaixe: rota `/curva-abc`, item de menu (permissão `curvaAbc`: gerência/admin),
  entrada em `ROUTE_PERMISSIONS`. Suíte ganha `tests/curvaAbc.test.mjs`.

## Passos

1. **Views + verificação:** criar as 3 views; `execute_sql` confere A/B/C=1001/2561/4094
   e sem_giro=545 / R$218k na 307 nov/2026. (sem TDD de código — é dado)
2. **Lógica pura TDD:** `curvaAbc.js` + `curvaAbc.test.mjs` (resumo com classe
   faltando, totais do sem giro, divisão por zero). RED→GREEN.
3. **Serviço + página + encaixe:** funções em `liveSales.js`, `CurvaAbcPage` +
   css, rota/menu/permissão. `npm run build` + `npm run test:insights` verdes.
4. **Commit.**
