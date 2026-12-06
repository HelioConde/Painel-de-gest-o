# Caber na tela sem rolar a página — Design

**Intenção:** O Hélio não gosta de ter que rolar a página para ver uma tela
inteira. O Tempo Real já foi resolvido (virou grade de cartões). Uma varredura
Playwright em 1536×864 achou **15 das 24 telas** que não cabem na vertical
(nenhuma estoura na horizontal). Este design define como fazer as telas
caberem, de forma consistente.

**Por quê:** é um painel operacional usado o dia todo; rolar a página a cada
tela cansa e esconde cabeçalho/menu. Queremos comportamento de "aplicativo":
moldura parada, só o conteúdo rola quando precisa.

## Objetivos
- Em desktop (~1536×864), a **página do navegador não rola**: sidebar e
  cabeçalho da tela ficam sempre visíveis; quando há conteúdo demais, só a área
  de conteúdo rola por dentro.
- Listas realmente grandes (Tabloide, Consultor, Pareto) ganham **paginação /
  "ver mais"**, para a área visível ficar curta de verdade.
- Um padrão único reaproveitado em todas as telas (base global), validado antes
  de espalhar.

## Não-objetivos
- Não mexer em dados, queries, Oracle ou Supabase. É só layout/CSS + um pouco de
  estado de UI (paginação).
- Não redesenhar as telas; só fazer caberem.
- Mobile não é alvo (lá rolar a página é natural e já tem topbar própria).

## Anti-objetivos (o que seria fracasso mesmo "funcionando")
- Quebrar a **impressão/PDF** (o painel tem `report-print.css` e gera PDF). Se
  a moldura de altura fixa recortar o relatório impresso, falhou.
- Esconder informação sem saída (uma lista paginada sem "ver mais").
- Barra de rolagem dupla ou cabeçalho que "pula" ao rolar.

## Restrições
- Frontend sobe só quando o Hélio faz merge (GitHub Pages). Nada vai pro ar aqui.
- Commits terminam com `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`.
- Não commitar sessão/dados comerciais.

## Abordagens consideradas
1. **Moldura fixa global** — mudança estrutural única (shell vira altura fixa,
   conteúdo rola por dentro). Resolve as 15 de uma vez, uniforme. Contra: exige
   cuidado com impressão e com listas gigantes.
2. **Tela a tela** (como o Tempo Real) — sob medida por tela. Caprichado, sem
   risco de impressão. Contra: muito trabalho, comportamento desigual.
3. **Híbrido (escolhido)** — moldura fixa como base + tratamento especial só
   onde a lista é gigante (paginação). Valida no trio Diária/Mensal/Fechamento
   antes de espalhar.

**Escolha do Hélio:** Híbrido; listas gigantes = **paginar / Top N + "ver mais"**.

## Como vai ser feito

### Base — "moldura fixa" (CSS global, só desktop ≥ 821px)
Estrutura atual: `main.main-area` (margin-left 248px, `min-height:100vh`) cresce
livre → o documento rola. Cada tela é `<div class="page"> .page-header + conteúdo`.

Mudança (em `styles.css`, dentro de `@media (min-width:821px)`):
- `.main-area` → `height:100vh; display:flex; flex-direction:column;
  overflow:hidden;`
- `.page` → `flex:1; min-height:0; overflow-y:auto;` (a área que rola)
- `.page-header` → `position:sticky; top:0; z-index:1;` com fundo sólido, para
  ficar fixo enquanto o conteúdo rola por baixo.
- **Impressão:** em `@media print`, resetar `.main-area{height:auto;
  overflow:visible}` `.page{overflow:visible}` `.page-header{position:static}`
  para o PDF/relatório sair inteiro.
- Mobile (< 821px) fica como está (rola a página, tem topbar).
- Sidebar: o `nav.nav-list` já rola dentro da sidebar; garantir que role
  limpo (a varredura viu o menu passar de 864px de altura).

### Piloto (validar antes de espalhar)
`DailyPage` (/diaria) e `MonthlyPage` (/mensal e /fechamento-mensal). Confirmar
que: KPIs + cabeçalho ficam parados, o acordeão de 17 setores rola por dentro, a
página não rola, e impressão continua inteira. Se o padrão precisar de ajuste,
ajusto na base antes de seguir.

### Espalhar (depois do "ok" no piloto), por grupo
- **Tabelas médias** (comparativo, perdas-alertas, diagnóstico-vendas,
  saúde-dados, perdas): a base já resolve o scroll da página; onde uma tabela
  domina, a própria área rola. Pareto-perdas (40 linhas) → paginação/Top N.
- **Listas gigantes** (tabloide +11.867, consultor-vendas +5.353,
  tabloide-efetividade +2.181): **paginação / Top N + "ver mais"**.
- **Cartões/seções** (radar, venda-setor): enxugar cabeçalho e adensar a grade.
- **Configurações** (+51px): só respiro/espaçamento.
- **Cartazes**: remedir (na varredura abriu com o modal "Qual formato?" aberto).

## O que fica a cargo da implementação
- Tamanho de "N" na paginação e o texto do "ver mais" (proponho N que preencha
  ~uma tela e rótulo "Ver todos (X)").
- Cor/altura exata do cabeçalho fixo (herdar do tema atual).
- Ordem exata de rollout das 12 telas restantes.
