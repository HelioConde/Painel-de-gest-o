# Design system — Painel de Gestão

Fonte única: `frontend/src/styles/tokens.css`. A camada `frontend/src/styles/brand-layer.css`
(importada por último em `main.jsx`) aplica os tokens sobre os estilos legados.

## Cores oficiais da marca (não substituir)

Extraídas dos pixels de `frontend/public/primor-icon.png` (mesmos valores nas logos de `src/assets`).

| Token | Valor | Uso |
|---|---|---|
| `--brand-green` | `#009742` | barras, ícones, preenchimentos, indicador da página atual |
| `--brand-green-text` | `#007a35` | texto verde e positivos (5,48:1 em branco) |
| `--brand-green-strong` | `#006b2e` | botão principal (texto branco 6,68:1) |
| `--brand-green-deep` | `#0c2418` | hover do botão principal, fundos escuros pontuais |
| `--sidebar-bg` | `#141a17` | sidebar (grafite quase neutro: verde saturado atrás de texto cansava a leitura) |
| `--sidebar-text` / `--sidebar-text-muted` | `#e6ece9` / `#aab6b0` | itens do menu / títulos de seção e rodapé |
| `--brand-red` | `#d82a23` | destaque pontual (etiqueta "Novo"), negativos em fundo |
| `--brand-red-text` | `#b8221c` | texto de valor negativo (6,4:1 em branco) |

O verde oficial em branco dá 3,81:1 — **não usar `#009742` em texto pequeno**; use `--brand-green-text`.
Ajustes permitidos: só luminosidade/transparência, mantendo a matiz da marca.

## Regras de uso

- **Verde e vermelho têm significado**: positivo/negativo, ação principal, destaque. Indicadores
  secundários (Diferença, % Variação) são neutros (`--ink-700`).
- **Cores categóricas** (uma por loja `--store-*-rgb`, ícones de setor) continuam próprias: servem
  para diferenciar séries em gráficos, não são cor de interface.
- **Neutros**: cinzas têm leve tom verde (matiz 150°, saturação ≤ 12%), nunca azulado. Os cinzas
  azulados herdados foram convertidos mantendo a mesma luminosidade, então o contraste não mudou.
- Sidebar recolhida mostra só o ícone; o nome vem do `title`/`aria-label` do item.
- Status nunca depende só da cor: sempre com sinal (+/−), ícone ou texto.
- Tipografia: 6 tamanhos por papel (`--text-xs` … `--text-2xl`); números com `tabular-nums`.
- Espaço em múltiplos de 4px (`--space-*`); raios `--radius-sm|md|lg`; sombras discretas.
- Foco: `:focus-visible` com contorno verde de 2px; campos ganham borda verde + anel suave.
- Listas longas usam `components/Pager.jsx` (linhas fora da página só somem na tela; impressão completa).

## Light Glass (`styles/brand-layer.css`)

- Fundo: `--canvas-warm` + halos `--halo-green|green-soft|red` no `.app-shell` (não rola).
- Cartões: `--glass-bg` (branco 0,68), borda `--glass-border`, contorno `--glass-edge`, sombra
  `--glass-shadow` com brilho interno, raio `--radius-xl`. A lista de superfícies fica num único
  seletor `.app-shell :is(...)`; card novo de tela entra nessa lista.
- **`backdrop-filter` só onde nada rola por trás ou em camadas sobrepostas** (topbar mobile, modais,
  assistente de IA, botão de recolher). Em cartões dentro de `.page` ele derrubava a rolagem de
  61 para 16–23 fps (teste A/B) e quase não aparecia sobre o fundo parado.
- Sidebar clara: `--sidebar-bg` branco 0,78, texto `--sidebar-text` (#2f3d36 ≈ 10:1), ativo com
  fundo verde 11% + barra `--brand-green` + texto `--brand-green-strong`.
- KPI `.kpi-card` mantém a faixa superior colorida (regra com `:where()` de propósito).

## Movimento (`styles/motion-layer.css`)

- Personalidade "Corporate", sem overshoot. Curvas: `--ease-enter` (entradas), `--ease-exit`,
  `--ease-move` (dado que muda). Durações: `--dur-micro` 150, `--dur-card` 200, `--dur-menu` 200,
  `--dur-modal` 220, `--dur-page` 260, `--dur-enter` 300, `--dur-chart` 560 ms; `--stagger` 40 ms;
  `--travel` 8 px.
- Só `transform`/`opacity`, `fill-mode: backwards` (nenhum transform fica no elemento depois).
- Entradas tocam na montagem da rota; filtros e abas não reiniciam. Números aparecem já com o
  valor real (sem contagem). Tabelas não animam linha a linha.
- Único loop: brilho do `LoadingState` (`.state-loading`).
- `prefers-reduced-motion`: `tokens.css` zera durações e `--travel`; brilho e elevações somem.

## Telas novas

Use as variáveis `--brand-*`, `--ink-*`, `--surface-*`, `--line-*` e `--space-*`. Não escreva HEX solto.
