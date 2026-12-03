# Venda por setor — plano de implementação

> **Para quem implementa:** SUB-SKILL OBRIGATÓRIA — use superpowers:executing-plans
> (execução inline, TDD por tarefa, uma revisão de branch no fim). Passos usam
> checkbox (`- [ ]`).

**Goal:** Nova tela "Venda por setor" no Painel: setores da rede no mês escolhido
(ordenados por venda), expansíveis para as 6 lojas, comparando com o mesmo mês do
ano anterior. Sem margem/lucro.

**Architecture:** View Postgres agregando `superus_sales_monthly_product` por setor
→ serviço PostgREST → módulo de rollup (lógica pura, testada) → página React que
reusa `useAsyncData`, formatadores e o padrão de linha-expansível da Venda em Tempo
Real. Encaixe de 4 pontos (rota, menu, permissão, página).

**Tech Stack:** React 19 + React Router 7 (HashRouter) + Vite 8, JSX (árvore `.jsx`;
ignorar o scaffold `.tsx` morto). Supabase JS (PostgREST, sem RPC). Testes: Node
test runner (`node --test`). Deploy: GitHub Pages.

**Spec:** docs/superpowers/specs/2026-12-03-venda-por-setor-design.md

## Global Constraints

- Nunca usar `gross_profit`/margem nesta tela — só `gross_sales`.
- Trabalhar na árvore `frontend/src/**.jsx`; não tocar no scaffold `.tsx`.
- Não tocar em nada do repositório do coletor.
- Lojas: 018, 033, 120, 212, 307, 600. Setores fantasma sempre ocultos:
  `ADM PATRIMONIAL`, `SERVICO`, `PRODUCAO/ACESSORIOS`, e `PEIXARIA`.
- Formatação só via `src/utils/formatters.js` (`money`, `percent`).
- Comparação anual só para meses fechados; nunca exibir variação anual inventada
  para o mês em curso.

## Review Focus

- Setor/loja com venda em só um dos dois anos (ex.: SUSHI na loja 120 sem 2025) →
  variação deve render "—", nunca NaN/Infinity nem "+Infinity%".
- Rede ou setor com total 0 no período → participação e variação sem divisão por
  zero (render "—"/0, não quebra).
- Mês escolhido sem dado no ano anterior → coluna "Ano passado" e variação "—",
  sem erro.
- Setor fantasma com resíduo (PEIXARIA ~R$1 mil) → fica oculto mesmo assim.
- Ordenação estável entre setores (e entre lojas) com vendas iguais.

---

### Task 1: View agregada `superus_sales_monthly_sector`

**Files:**
- Migration Supabase (nova): `superus_sales_monthly_sector` como VIEW.
- Verificação: consulta SQL de leitura da view.

**Interfaces:**
- Produz: view com colunas `store_code (text)`, `month_start (date)`,
  `sector_code (int)`, `sector_name (text)`, `gross_sales (numeric)`,
  `item_quantity (numeric)` = soma de `superus_sales_monthly_product` agrupada por
  `store_code, month_start, sector_code, sector_name`. Sem filtro de setor na view
  (o filtro de fantasma fica na query do cliente, para a view ficar genérica).

- [ ] **Step 1: Escrever a migration** criando
  `create view superus_sales_monthly_sector as select store_code, month_start,
  sector_code, sector_name, sum(gross_sales) as gross_sales, sum(quantity) as
  item_quantity from superus_sales_monthly_product group by 1,2,3,4;`
  (conferir RLS/anon: a view deve ser legível pela anon key como as tabelas base.)
- [ ] **Step 2: Aplicar** via `apply_migration`.
- [ ] **Step 3: Verificar** com
  `select * from superus_sales_monthly_sector where month_start='2026-11-01' and
  store_code='307' order by gross_sales desc limit 5;`
  Esperado: linhas por setor batendo com o agregado conhecido (Açougue ~R$ 879.600
  na 307 em nov/2026).
- [ ] **Step 4: Verificar leitura anônima** (a view aparece no PostgREST e a anon
  key consegue ler). Se não, conceder `grant select` apropriado na migration.

### Task 2: Lógica de rollup (TDD)

**Files:**
- Create: `frontend/src/utils/vendaSetor.js`
- Test: `frontend/tests/vendaSetor.test.mjs`

**Interfaces:**
- Consome: linhas cruas `{ store_code, month_start, sector_code, sector_name,
  gross_sales }` da view (dois meses: atual e mesmo mês do ano anterior).
- Produz:
  - `variacaoPercent(atual, anterior) -> number | null` (null quando anterior
    é 0/nulo).
  - `const SETORES_OCULTOS = ['ADM PATRIMONIAL','SERVICO','PRODUCAO/ACESSORIOS','PEIXARIA']`
  - `rollupSetores(rows, { mesAtual, mesAnterior }) -> { rede: {atual, anterior,
    variacao}, setores: [{ sector_name, atual, anterior, variacao, participacao,
    lojas: [{ store_code, atual, anterior, variacao }] }] }`
    setores ordenados por `atual` desc (desempate por nome); lojas idem; setores
    ocultos removidos; `participacao = atual/rede.atual*100` (0 se rede.atual=0).

- [ ] **Step 1: Escrever os testes que falham** em `tests/vendaSetor.test.mjs`:
  - `variacaoPercent(110,100)===10`; `variacaoPercent(90,100)===-10`;
    `variacaoPercent(50,0)===null`; `variacaoPercent(0,0)===null`.
  - `rollupSetores` com um conjunto pequeno (2 setores reais + 1 oculto PEIXARIA,
    2 lojas, 2 meses) retorna: setor oculto ausente; ordenação por venda; `rede.atual`
    = soma; `participacao` somando ~100 entre setores; loja só com mês atual →
    `variacao: null`.
  - `rede`/`participacao` sem divisão por zero quando tudo é 0.
- [ ] **Step 2: Rodar e ver falhar** — de `frontend/`:
  `node --test tests/vendaSetor.test.mjs` → FAIL (módulo inexistente).
- [ ] **Step 3: Implementar** `src/utils/vendaSetor.js` (ESM `export`) com o mínimo
  para passar.
- [ ] **Step 4: Rodar e ver passar** — `node --test tests/vendaSetor.test.mjs` → PASS.
- [ ] **Step 5: Somar ao suite** — adicionar `tests/vendaSetor.test.mjs` ao script
  `test:insights` do `frontend/package.json`; rodar `npm run test:insights` → tudo
  verde.
- [ ] **Step 6: Commit.**

### Task 3: Serviço, página e encaixe (rota, menu, permissão)

**Files:**
- Modify: `frontend/src/services/liveSales.js` (nova `getMonthlySector`)
- Create: `frontend/src/pages/VendaSetorPage.jsx` (+ CSS: reusar classes da Tempo
  Real ou `VendaSetorPage.css` próprio)
- Modify: `frontend/src/App.jsx` (lazy import + `<Route path="/venda-setor">`)
- Modify: `frontend/src/components/AppShell.jsx` (um item no array `NAV`)
- Modify: `frontend/src/auth/permissions.js` (`vendaSetor` em cada papel de
  PERMISSIONS + entrada em ROUTE_PERMISSIONS)

**Interfaces:**
- Consome: `rollupSetores`/`variacaoPercent` (Task 2); view (Task 1); `useAsyncData`,
  `money`, `percent`.
- `getMonthlySector({ stores, months }) -> rows[]` — select na view filtrando
  `month_start in (months)` e `store_code` (reusar `applyStores`), sem `.limit`
  apertado (resultado é pequeno).

- [ ] **Step 1: Serviço** — `getMonthlySector` em `liveSales.js` lendo
  `superus_sales_monthly_sector`, filtrando os dois meses; excluir setores ocultos
  na query (`.not('sector_name','in',(...))`) ou deixar o rollup filtrar.
- [ ] **Step 2: Página** `VendaSetorPage.jsx`: carrega via `useAsyncData`,
  determina mês padrão (último mês fechado com dado), monta `months=[atual,
  mesmoMesAnoAnterior]`, chama o serviço, passa pelo `rollupSetores`, renderiza a
  lista de setores (linha-expansível → tabela de lojas) com estados
  Loading/Error/Empty, igual à Tempo Real. Colunas: Venda / Ano passado / Variação
  (`percent`, verde/vermelho) / Participação. Seletor de mês.
- [ ] **Step 3: Encaixe** — rota `/venda-setor` em `App.jsx` com
  `<ProtectedRoute permission="vendaSetor">`; item no `NAV` (ícone lucide, p.ex.
  `LayoutGrid`/`Boxes`, `permission: "vendaSetor"`); `vendaSetor` em PERMISSIONS
  (gerencia/admin true; prevencao/atendimento conforme hoje) e em ROUTE_PERMISSIONS.
- [ ] **Step 4: Verificar build** — de `frontend/`: `npm run build` → sem erro.
- [ ] **Step 5: Verificar suite** — `npm run test:insights` → verde (inclui o teste
  de navegação, que deve seguir passando com a nova rota em RELATÓRIOS).
- [ ] **Step 6: Smoke manual** — `npm run dev`, abrir `/#/venda-setor`: setores
  carregam, expandir mostra as 6 lojas, variação colorida, mês trocável. Conferir um
  número contra o banco (Açougue nov/2026 rede ≈ R$ 7,08 mi).
- [ ] **Step 7: Commit.**

---

## Notas

- **Mês em curso (parcial)** via `daily_sector`, sem comparação anual, fica para uma
  2ª iteração (não é da v1) — mantém o escopo enxuto e evita número anual falso.
- A tela não tem teste de componente (o repo testa só lógica pura + Playwright QA);
  por isso a lógica foi isolada em `utils/vendaSetor.js` e é o alvo do TDD.
