# Migração das Perdas para o Oracle — Plano de Implementação

> **Para execução:** usar superpowers:executing-plans (inline) ou subagent-driven. Passos em checkbox (`- [ ]`).

**Goal:** Substituir a coleta de Perdas por raspagem de tela do SUPERUS (relatório "Produtos por MIP", que trava na aba Produtos e causa o 0x2 do sync das 5h) por uma coleta direta do Oracle, mantendo paridade total com o que as telas já consomem.

**Architecture:** Espelha a migração já feita nas Vendas (`oracle/report_hierarchy.collect_period_parsed` + `supabase/reports_live_sync`). Um coletor novo lê as Perdas do Oracle a partir da view canônica **`MIX.NEXO_MIP`** (que já aplica o netting/classificação do SUPERUS), entrega o mesmo contrato que `parsers/loss_html.parse_loss_html` + `supabase/loss_payload.build_loss_rows` produzem hoje, grava na mesma tabela (`loss_period_snapshots`) e é religado no `automation/daily_sync`. A raspagem vira fallback desligado, não é apagada.

> **PIVÔ 2026-12-06 (reverse-engineering):** a fonte NÃO é `MIX.PEDIDOS` op41 cru — isso super-conta ~2x (inclui movimentações internas; nenhuma coluna de quantidade reproduz a perda do relatório). A fonte real é **`MIX.NEXO_MIP`**. E o Hélio **dispensou a paridade exata com o relatório antigo** — adotamos a **definição limpa** da view como verdade. Grupo B (Troca/Devolução/Consumo) sai da MESMA view.

**Tech Stack:** Python 3.14, oracledb (thin, somente-leitura), Supabase REST, pytest.

**Spec:** este arquivo (desenho aprovado em 2026-12-06 nesta sessão; descobertas registradas na memória `perdas-migracao-oracle`).

## Global Constraints

- **Somente-leitura no Oracle.** Reusar `oracle/connection.oracle_run_query`. Códigos de loja vêm de `config/stores` (nunca de entrada externa) — montar `IN (...)` só com inteiros da config, como em `report_hierarchy`.
- **Definição limpa é o portão (paridade exata com o scrape foi DISPENSADA pelo Hélio em 2026-12-06).** Perda = `NEXO_MIP` com `TIPO='Quebra'` (operação 'PERDA MIP - LOJA') + `CLASSIFICACAO` classificada `LOSS` por `classify_loss_mip` (fail-closed p/ ambíguos) − exclusões de produto (`410364` MUCHIBA/OSSO, termo `BROCOLIS`). Números limpos de referência (nov/2026, mês inteiro), que o coletor deve reproduzir determinística­mente: **307**=262 prod/R$49.420,93; **212**=353/R$41.495,85; **600**=266/R$48.524,94; **120**=256/R$50.444,93; **033**=411/R$69.981,69; **018**=335/R$34.855,66. Esses valores substituem a antiga âncora 403/65.049,66.
- **Regra de perda já existe no projeto:** `config/loss_rules.classify_loss_mip` (mantém só motivos `LOSS`, fail-closed p/ novos) + `business/loss_products.filter_loss_indicator_products` + exclusões (`MUCHIBA/OSSO` cod 410364, termo `BROCOLIS`). Reusar, não reescrever.
- **Não quebrar as telas:** o formato da linha em `loss_period_snapshots` (colunas + `details`) deve ficar idêntico ao de `build_loss_rows`.
- Commits terminam com `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`. Claude nunca faz merge do PR.

## Fatos de origem já confirmados (reverse-engineering 2026-12-06)

- **Fonte = view `MIX.NEXO_MIP`** (colunas: `LOJA`=superus_code, `OPERACAO` texto, `TIPO` ['Quebra'/'Troca'/'Consumo'/'Devolução'], `EMISSAO`, `CODIGO`=produto, `QUANTIDADE`, `QUANTIDADETOTAL` [c/ embalagem], `VALORUNITARIO`, `TOTAL`, `MIP`, `CLASSIFICACAO` [nome do motivo, p.ex. 'PERDA ACOUGUE'], `CHAVEPEDIDO`). A view já faz o netting que a op41 crua não faz (cod3925 op41=225 → NEXO=1; cod133699 op41=599 → NEXO=292).
- **Perda = `TIPO='Quebra'`** (op 'PERDA MIP - LOJA'). As outras `TIPO` são o Grupo B: Troca (TROCA MIP / TROCA FORNECEDOR), Devolução (DEVOLUCAO FORNECEDOR *), Consumo (MANUTENCAO LOJA MIP).
- **Classificação do motivo:** `classify_loss_mip(CLASSIFICACAO)` já bate (mestra de nome = `MIX.TIPOMOVIMENTACAOPRODUTOS`). LOSS presentes: PERDA ACOUGUE/PADARIA/FRIOS/ROTISSERIA/PRODUTOS NATURAIS/PIZZARIA (+ HORTIFRUTI/FLORES/EMPORIO/FAST FOOD/SUSHI quando houver). Ambíguos (PERDA LOJA, DOACAO, None) ficam fora (fail-closed).
- **Monetário:** `total_value = SUM(NEXO.total)` (= quantidade×valorunitario); quantidade da perda = `SUM(NEXO.quantidade)`. Custo/preço-venda: decidir no coletor (NEXO tem `valorunitario`/`total`; se precisar de custo, cruzar com `produtos`). Sem portão de paridade exata — a definição limpa É a verdade.
- Exclusões de produto continuam: `410364` (MUCHIBA/OSSO) e termo `BROCOLIS` (reusar `config/loss_rules`).

## File Structure

- `backend/src/oracle/loss_hierarchy.py` (novo) — coletor Oracle de Perdas → dict no contrato de `parse_loss_html` (por loja: `grand_totals` + `sectors[].mips[].products[]`).
- `backend/src/oracle/loss_queries.py` (novo) — SQL + resolução dos motivos LOSS (`i.mip` → nome → `classify_loss_mip`).
- `backend/src/supabase/loss_live_sync.py` (novo) — `sync_loss_live(run_query, repository, today, stores)`: monta as linhas current+previous (previous = ano anterior) por loja, junta contexto de venda reusando `collect_period_parsed`, grava em `loss_period_snapshots`.
- `backend/src/automation/daily_sync.py` (modif.) — injeta a coleta Oracle no lugar de `sync_losses_from_superus`; `check_losses_sync` continua lendo o Supabase.
- `backend/src/app/controller.py` (modif.) — `--sync-loss-live` + fiação.
- `scripts/run-daily-sync.ps1` (modif.) — chamar `--sync-loss-live` de forma aditiva (ou já embutido no `--daily-sync`).
- Testes em `backend/tests/` espelhando cada módulo, com fixtures derivadas dos HTMs reais.

---

## Task 1: Resolver motivos LOSS e a hierarquia de setor (consulta base)

**Files:** Create `backend/src/oracle/loss_queries.py`, `backend/tests/oracle/test_loss_queries.py`.

**Interfaces:**
- Consome: `oracle_run_query`, `config/stores.STORES`, `config/loss_rules.classify_loss_mip` + exclusões.
- Produz: `fetch_loss_rows(run_query, loja_superus:int, inicio:date, fim:date) -> list[dict]` com uma linha por produto de perda já classificada LOSS (campos: classificacao/mip_nome, product_code, quantity, total_value, [custo/preço se resolvidos]). SQL sobre `MIX.NEXO_MIP`.

- [x] (feito 2026-12-06) Fonte, definição e mestra de motivo cravadas — ver "Fatos de origem" acima. Mestra = `TIPOMOVIMENTACAOPRODUTOS`; `classify_loss_mip` bate.
- [ ] Teste de integração (marcado, Oracle real): `fetch_loss_rows(17, 01/11, 30/11)` → 262 produtos, qtd 2568.88, total_value 49420.93 (loja 307). Ver falhar antes da query existir.
- [ ] Implementar a SQL sobre `NEXO_MIP` (loja via `config/stores` só inteiros; `TIPO='Quebra'`; classificar `CLASSIFICACAO` por `classify_loss_mip`; aplicar exclusões de produto). Período por `EMISSAO >= :ini AND < :fim`.
- [ ] Rodar até bater os 6 números limpos da seção Global Constraints; commit.

## Task 2: Coletor Oracle no contrato do parser (`loss_hierarchy.py`)

**Files:** Create `backend/src/oracle/loss_hierarchy.py`, `backend/tests/oracle/test_loss_hierarchy.py`.

**Interfaces:**
- Consome: `fetch_loss_rows` (Task 1).
- Produz: `collect_losses_parsed(run_query, loja:str, inicio:date, fim:date) -> dict` idêntico em forma ao retorno de `parse_loss_html` (`grand_totals`, `sectors[].mips[].products[]`, `source`), já filtrado (equivalente a `filter_loss_indicator_products`).

- [ ] Teste: `collect_losses_parsed` para 307/nov reproduz `grand_totals` e a contagem por setor do HTM real (`loss_307_current.htm`), tolerância monetária `MONEY_RECONCILIATION_TOLERANCE`.
- [ ] Implementar o montador (agrupar itens por setor→mip→produto; `top_losses`; totais).
- [ ] Verificar as 6 lojas (current) contra os HTMs salvos; commit.

## Task 3: Sync das Perdas pelo Oracle (`loss_live_sync.py`)

**Files:** Create `backend/src/supabase/loss_live_sync.py`, `backend/tests/supabase/test_loss_live_sync.py`.

**Interfaces:**
- Consome: `collect_losses_parsed` (Task 2), `oracle/report_hierarchy.collect_period_parsed` (contexto de venda), `supabase/loss_repository`.
- Produz: `sync_loss_live(run_query, repository, *, today, stores) -> dict` que monta as linhas current+previous (previous = mesmo período −1 ano) por loja, no formato de `build_loss_rows`, e faz upsert+read-back em `loss_period_snapshots`.

- [ ] Teste: a linha montada tem as mesmas chaves que `build_loss_rows` (comparar com a linha gravada do run 30/11); `current_total_value`/`current_record_count`/`current_sales_value` batem a âncora.
- [ ] Implementar reusando os cálculos de `loss_payload` (variações, `loss_sales_percent`, `details`).
- [ ] Validar read-back p/ 307; commit.

## Task 4: Religar o daily e expor o comando

**Files:** Modify `backend/src/automation/daily_sync.py`, `backend/src/app/controller.py`, `scripts/run-daily-sync.ps1`. Tests em `backend/tests/automation/test_daily_sync.py`.

**Interfaces:**
- Consome: `sync_loss_live` (Task 3).
- Produz: `--sync-loss-live` no controller; `DailySynchronizer` usando a fonte Oracle para Perdas (sem abrir SUPERUS).

- [ ] Teste: `DailySynchronizer` com `losses_sync` Oracle injetado conclui PERDAS sem chamar `execute_losses` (mock) e passa o `check_losses_sync`.
- [ ] Trocar `sync_losses_from_superus` pela fonte Oracle na fiação do daily; manter a raspagem como fallback desligado (flag/const).
- [ ] Rodar a suíte inteira (`pytest`) verde; commit.

## Task 5: Validação end-to-end e paridade das 6 lojas

**Files:** script de verificação em `backend/scripts/` ou teste de integração.

- [ ] Rodar `--sync-loss-live` real (sem `--sync`) e conferir as 6 lojas current+previous contra os HTMs/último snapshot; divergência > tolerância = falha.
- [ ] `--check-daily-sync` passa PERDAS lendo o Supabase.
- [ ] Documentar no PR a prova de paridade (tabela 6 lojas) e que a janela do SUPERUS não abre mais.

## Review Focus

- **Previous (−1 ano):** período previous usa `_previous_year` (29/02 → 28/02) como em `loss_payload`. Teste com ano bissexto.
- **Loja sem perda no período:** a query deve devolver a loja com zeros (6 lojas sempre presentes), não sumir — senão o quality gate (6 lojas) quebra.
- **Motivo MIP novo/ambíguo:** fail-closed — não entra no indicador até classificar (igual `classify_loss_mip`); teste com um motivo fora da lista.
- **STATUS do pedido:** itens de pedido cancelado/não-baixado não podem contar (origem do 0x45/diferença na Task 1).
- **Exclusões de produto:** `MUCHIBA/OSSO` (410364) e `BROCOLIS` saem do indicador; teste garante que continuam fora pela via Oracle.
