# Venda por setor — design

Data: 2026-12-03
Status: aprovado (conceito validado em mockup com dados reais)
Autor: Hélio + Claude

## Intenção e porquê

O Painel mostra o faturamento no nível de **loja** (Venda em Tempo Real, Diária,
Mensal). Quando uma loja cai, o gestor não enxerga **qual departamento** puxou sem
abrir loja por loja e somar de cabeça. A tela **Venda por setor** inverte o eixo:
escolhe-se um setor (Açougue, Mercearia, Hortifruti…) e vê-se como ele está **na
rede inteira** no mês, comparado ao ano passado, e **em qual loja** vai bem ou mal.

Responde a pergunta que o painel hoje não responde num lugar só:
> "O Açougue da rede subiu ou caiu neste mês vs. ano passado — e em qual loja?"

## Objetivos

- Lista de **setores** da rede no mês escolhido, ordenada por venda, com: Venda,
  Ano passado, Variação %, Participação % (peso no faturamento da rede).
- Expandir um setor mostra as **6 lojas** daquele setor, ranqueadas, com Venda /
  Ano passado / Variação.
- Comparação **vs. mesmo mês do ano passado** para meses fechados (mesma lógica do
  resto do painel).
- Encaixar nos padrões existentes do Painel (menu, rota, permissão, formatadores,
  linha-expansível) — a tela é majoritariamente composição.

## Não-objetivos

- **Margem/lucro** (o usuário vetou explicitamente este módulo). A tela usa só
  `gross_sales`, nunca `gross_profit`.
- Nível de **produto** dentro do setor (isso é o módulo "Curva ABC", separado).
- Reescrever o drill-down loja→setor que a Venda em Tempo Real já tem (hoje).

## Anti-objetivos (o que tornaria isto um fracasso mesmo "funcionando")

- Mostrar um **% de variação anual inventado** para o mês em curso (a tabela diária
  de setor só existe desde ago/2026; não há base 2025 diária para comparar o
  parcial). Preferir "sem comparação" a um número falso.
- Buscar as ~1,1 M linhas de produto no cliente para somar por setor (lento,
  frágil). A agregação tem de vir pronta do banco.

## Restrições

- **Dados (verificado em 2026-12-03):**
  - `superus_sales_monthly_product` cobre **jan/2025 → mês corrente**, tem
    `sector_code`/`sector_name`, 6 lojas (018, 033, 120, 212, 307, 600) — é a fonte
    da comparação anual por setor.
  - `superus_sales_daily_sector` cobre **ago/2026 → hoje** — serve ao mês corrente
    (parcial), sem base anual.
  - Setores "fantasma" a ocultar: `ADM PATRIMONIAL`, `SERVICO`,
    `PRODUCAO/ACESSORIOS` (administrativos) e `PEIXARIA` quando ~0.
- **Integração (verificado no código):** frontend React 19 + Vite, JSX (árvore
  `.jsx`; ignorar o scaffold `.tsx` morto). Lê o Supabase direto via PostgREST
  (`src/lib/supabase.js`), sem camada RPC. Formatadores em `src/utils/formatters.js`
  (`money`, `percent`). Menu em `src/components/AppShell.jsx` (array `NAV`), rotas em
  `src/App.jsx`, permissões em `src/auth/permissions.js`. Deploy: GitHub Pages.

## Abordagens consideradas

- **A — Estender o drill da Venda em Tempo Real com seletor de mês.** Rejeitada:
  continua loja→setor; não dá a visão de um setor atravessando as lojas.
- **B — Nova página setor→lojas, mês + ano passado (ESCOLHIDA).** Inverte o eixo,
  preenche o buraco, reusa o padrão de linha-expansível e os formatadores.
- **C — Matriz/heatmap setor × loja.** Rejeitada para a v1: mais densa, pior no
  celular. Pode virar um modo alternativo depois.

## O "como" decidido

1. **Fonte de dados — view agregada no banco.** Criar uma **VIEW** Postgres
   `superus_sales_monthly_sector` que soma `superus_sales_monthly_product` por
   `store_code, month_start, sector_code, sector_name` (colunas: `gross_sales`,
   `item_quantity`/`quantity`), espelhando o formato de `superus_sales_daily_sector`.
   É só uma view (sem mudança no sync). O frontend seleciona um resultado pequeno
   (~17 setores × 6 lojas × 2 meses ≈ 200 linhas), filtrando pelos dois meses
   (atual e mesmo mês do ano anterior). Setores fantasma filtrados na query.
2. **Serviço.** Nova função em `src/services/liveSales.js`, p.ex.
   `getMonthlySector({ stores, months })` lendo a view (sem `.limit` apertado).
3. **Página.** `src/pages/VendaSetorPage.jsx` (+ CSS próprio ou classes reusadas da
   Tempo Real). Usa `useAsyncData`. Agrega por setor (rede) e guarda o detalhe por
   loja para a linha-expansível. Seletor de mês (padrão: último mês com dado).
4. **Métricas:** Venda (`gross_sales`), Ano passado, Variação %, Participação %.
   Sem margem. Quantidade de itens fica disponível na view mas não é exibida na v1.
5. **Mês em curso:** entra como acumulado parcial (via `daily_sector`) **sem**
   coluna de comparação anual, com aviso. (Pode ficar para uma 2ª iteração.)
6. **Encaixe (4 pontos):** rota em `App.jsx` (`/venda-setor`), item no `NAV` de
   `AppShell.jsx`, permissão `vendaSetor` em `permissions.js` (PERMISSIONS +
   ROUTE_PERMISSIONS), página nova. Sem tocar em nada do coletor.

## O que fica a cargo de quem implementa

- A forma exata da query da view no PostgREST (filtro de meses, exclusão de setores
  fantasma) e se o seletor de mês lista meses fechados a partir do range disponível.
- Se o modo "mês em curso (parcial)" entra já na v1 ou numa 2ª iteração.
- Classes CSS: reusar as da Tempo Real (`realtime-store-row`/`realtime-sectors`) ou
  criar `venda-setor-*` próprias.
