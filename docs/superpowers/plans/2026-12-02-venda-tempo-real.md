# Venda em Tempo Real — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nova tela "Venda em Tempo Real" que mostra o faturamento de hoje por loja, atualizando ao longo do dia, comparado com o mesmo dia da semana do ano passado (dia inteiro).

**Architecture:** Reaproveita a engrenagem da Venda Diária. Um coletor já existente lê `produtos_movimento` (que fica viva durante o dia) para HOJE e para a mesma quarta do ano passado; o montador de snapshot existente produz a hierarquia loja→setor→grupo→subgrupo; grava uma linha `REALTIME` em `superus_period_snapshots`. Um job no PC roda a cada ~60s (06h–24h). O frontend (GitHub Pages) lê o snapshot do Supabase e faz polling de 60s.

**Tech Stack:** Python 3.12 (backend, pytest, python-oracledb thin), Supabase REST, React 19 + Vite (frontend, testes em `node --test` `.mjs`).

**Spec:** `docs/superpowers/specs/2026-12-02-venda-tempo-real-design.md`

## Global Constraints

- Comparação "anterior" = mesmo dia da semana do ano passado, **−364 dias**, **dia inteiro** (reusa a convenção da Venda Diária).
- Base de dados = `produtos_movimento`, filtro `flag='V'`, valor = `SUM(valortotal)`. Nunca usar a coluna `LUCRO`.
- 6 lojas (store_code→LOJA Oracle, de `src/config/stores.py`): 307→17, 212→15608, 600→63395, 120→66471, 033→72731, 018→74964.
- Métrica da v1 = **só faturamento** (`metric='monetary'`). Cupons/ticket ficam para v2.
- Snapshot: tabela `superus_period_snapshots`, `snapshot_type='REALTIME'`, `slug='tempo-real'`, `snapshot_key = f'{today}|REALTIME|tempo-real'` (uma linha por dia, sobrescrita a cada run).
- Atualização ≤ 60s; janela do sync 06:00–23:59.
- Frontend: rota `/tempo-real`, aparece no menu **logo depois de Eventos**; permissão `vendaTempoReal` (perfis `admin` e `gerencia`).
- Aditivo: nada pode derrubar o job das 5h (`--daily-sync`), o `--sync-live-sales` nem o `--sync-reports-live`.

## Review Focus

- **Zero venda hoje (madrugada / antes de abrir):** a tela mostra 0 × ano passado (dia inteiro), sem erro. Teste na Task 2 (caso "nenhuma loja vendeu") e tolerado no front por `getDetails` retornando a rede com `current_value=0`.
- **Loja ainda sem venda, outras vendendo:** as 6 lojas sempre aparecem; a sem venda mostra 0. Teste na Task 2 (caso parcial: 2 lojas com venda).
- **Snapshot ainda não existe (primeiro run do dia não rodou):** `getRealtimeSnapshot()` devolve `null` e a página mostra estado vazio, não erro. Teste na Task 4 (`getRealtimeStoreRows(null) === []`).
- **Setor que existe no ano passado mas não hoje (ou vice-versa):** a hierarquia preenche os 17 setores com zero; sem quebra. Coberto por `build_sales_hierarchy_pair` (já existente) e exercitado pelo caso parcial da Task 2.
- **Dado velho (sync parou):** a tela exibe "atualizado às HH:MM" (de `updated_at`) para o usuário perceber defasagem. Teste na Task 4 (`getRealtimeUpdatedAt`).

---

### Task 1: Período e tipo REALTIME

**Files:**
- Modify: `backend/src/business/periods.py`
- Modify: `backend/src/business/planner.py` (enum `ReportKind`)
- Test: `backend/tests/test_realtime_periods.py`

**Interfaces:**
- Produces: `realtime_periods(today: date) -> tuple[ReportPeriod, ReportPeriod]` — current `(today, today)`, previous deslocado −364 dias.
- Produces: `ReportKind.REALTIME = 'REALTIME'`.

- [ ] **Step 1: Write the failing test**

```python
from datetime import date
from src.business.periods import realtime_periods, ReportPeriod
from src.business.planner import ReportKind

def test_realtime_periods_hoje_e_mesmo_dia_semana_ano_passado():
    current, previous = realtime_periods(date(2026, 12, 2))
    assert current == ReportPeriod(date(2026, 12, 2), date(2026, 12, 2))
    assert previous == ReportPeriod(date(2025, 12, 3), date(2025, 12, 3))  # -364 = mesma quarta

def test_report_kind_realtime_existe():
    assert ReportKind.REALTIME.value == 'REALTIME'
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && .venv/Scripts/python -m pytest tests/test_realtime_periods.py -v`
Expected: FAIL (ImportError: `realtime_periods` / `REALTIME`).

- [ ] **Step 3: Implement**

Em `periods.py`, adicionar `realtime_periods(today: date) -> tuple[ReportPeriod, ReportPeriod]`: `current = ReportPeriod(today, today)`; `return current, current.shifted_days(-364)`.
Em `planner.py`, adicionar o membro `REALTIME = 'REALTIME'` ao `ReportKind`.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd backend && .venv/Scripts/python -m pytest tests/test_realtime_periods.py -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/src/business/periods.py backend/src/business/planner.py backend/tests/test_realtime_periods.py
git commit -m "feat(realtime): período dia-corrente e ReportKind.REALTIME"
```

---

### Task 2: Montagem e sync do snapshot REALTIME

**Files:**
- Create: `backend/src/supabase/realtime_sync.py`
- Test: `backend/tests/test_realtime_sync.py`

**Interfaces:**
- Consumes: `collect_period_parsed(run_query, period)` (`src/oracle/report_hierarchy.py`); `build_sales_snapshot(*, run_id, reference_date, job, current, previous)` (`src/business/snapshots.py`); `ReportJob`, `ReportKind` (`src/business/planner.py`); `realtime_periods` (`src/business/periods.py`); `SalesSnapshotRepository.upsert_rows`/`read_back` (`src/supabase/repository.py`); `_finalize_row` (`src/supabase/reports_live_sync.py`, reusado para arredondar a 2 casas e montar o payload leve).
- Produces: `REALTIME_SLUG = 'tempo-real'`; `build_realtime_row(run_query, *, today: date) -> dict`; `sync_realtime(run_query, repository, *, today: date | None = None) -> dict`.

Nota: `build_sales_snapshot` já tolera dado parcial — `build_sales_hierarchy_pair` preenche sempre os 17 setores (zero onde não houve venda) e o coletor sempre emite as 6 lojas; portanto o quality gate (17 setores / 6 lojas) passa mesmo cedo no dia. Não é preciso afrouxar nada.

- [ ] **Step 1: Write the failing test**

```python
from datetime import date
from src.config.stores import STORES
from src.supabase.realtime_sync import build_realtime_row

def _row(loja, setor_nome, grupo, grupo_nome, sub, sub_nome, venda):
    return {'LOJA': loja, 'SETOR': 1, 'SETOR_NOME': setor_nome, 'GRUPO': grupo,
            'GRUPO_NOME': grupo_nome, 'SUBGRUPO': sub, 'SUBGRUPO_NOME': sub_nome,
            'VENDA': venda, 'QTD': 0, 'CUSTO': 0}

def _fake_partial():
    # hoje: só 2 lojas venderam; ano passado: as 6 lojas (dia inteiro)
    hoje = date(2026, 12, 2)
    def run_query(sql, binds):
        if binds['ini'] == hoje:  # período atual = hoje
            return [_row(15608, 'ACOUGUE', 10, 'AVE', 3290, 'FRANGO', 300.72),
                    _row(72731, 'ACOUGUE', 10, 'AVE', 3290, 'FRANGO', 361.86)]
        return [_row(int(s.superus_code), 'ACOUGUE', 10, 'AVE', 3290, 'FRANGO', 1000.0)
                for s in STORES.values()]
    return run_query

def test_realtime_row_tolera_dado_parcial():
    row = build_realtime_row(_fake_partial(), today=date(2026, 12, 2))
    assert row['snapshot_type'] == 'REALTIME'
    assert row['slug'] == 'tempo-real'
    assert row['current_end'] == '2026-12-02'
    assert row['previous_end'] == '2025-12-03'
    assert row['store_count'] == 6
    assert row['sector_count'] == 17
    assert row['current_value'] == 662.58   # 300.72 + 361.86
    assert row['previous_value'] == 6000.0   # 6 x 1000

def test_realtime_row_sem_venda_hoje_nao_quebra():
    def run_query(sql, binds):
        if binds['ini'] == date(2026, 12, 2):
            return []  # ninguém vendeu ainda
        return [_row(int(s.superus_code), 'ACOUGUE', 10, 'AVE', 3290, 'FRANGO', 1000.0)
                for s in STORES.values()]
    row = build_realtime_row(run_query, today=date(2026, 12, 2))
    assert row['current_value'] == 0.0
    assert row['previous_value'] == 6000.0
    assert row['store_count'] == 6
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && .venv/Scripts/python -m pytest tests/test_realtime_sync.py -v`
Expected: FAIL (módulo `realtime_sync` inexistente).

- [ ] **Step 3: Implement `build_realtime_row` e `sync_realtime` em `backend/src/supabase/realtime_sync.py`**

`build_realtime_row(run_query, *, today)`:
- `current_period, previous_period = realtime_periods(today)`.
- Montar `job = ReportJob(kind=ReportKind.REALTIME, slug=REALTIME_SLUG, current_period=current_period, previous_period=previous_period, metric='monetary', metadata={'name': 'Venda em Tempo Real', 'mode': 'REALTIME'})`.
- `current = collect_period_parsed(run_query, current_period)`; `previous = collect_period_parsed(run_query, previous_period)`.
- `run_id = f'realtime-{today.isoformat()}-{uuid4().hex[:8]}'`.
- `row = build_sales_snapshot(run_id=run_id, reference_date=today.isoformat(), job=job, current=current, previous=previous)`.
- `return _finalize_row(row)`.

`sync_realtime(run_query, repository, *, today=None)`:
- `today = today or datetime.now(UTC).astimezone().date()`.
- `row = build_realtime_row(run_query, today=today)`; `repository.upsert_rows([row])`; `repository.read_back(row)`.
- Retornar `{'status': 'PASS', 'snapshot_key': row['snapshot_key'], 'current_value': row['current_value'], 'previous_value': row['previous_value'], 'store_count': row['store_count'], 'synced_at': datetime.now(UTC).isoformat()}`.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd backend && .venv/Scripts/python -m pytest tests/test_realtime_sync.py -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add backend/src/supabase/realtime_sync.py backend/tests/test_realtime_sync.py
git commit -m "feat(realtime): snapshot REALTIME a partir do Oracle (tolera dia parcial)"
```

---

### Task 3: Comando CLI `--sync-realtime` e script de agendamento

**Files:**
- Modify: `backend/src/app/controller.py`
- Create: `scripts/run-realtime-sync.ps1`

**Interfaces:**
- Consumes: `sync_realtime` (Task 2); `SalesSnapshotRepository`; o helper de inicialização/`oracle_run_query` que `run_reports_live_command` já usa.
- Produces: `run_realtime_command(today)` e a flag `--sync-realtime`.

- [ ] **Step 1: Implement o comando (espelhar `run_reports_live_command`)**

Em `controller.py`: importar `sync_realtime`; adicionar `run_realtime_command(today)` igual ao `run_reports_live_command`, trocando a chamada por `sync_realtime(run_query, repository, today=today)`; registrar o argumento `--sync-realtime` (store_true) e o dispatch `if args.sync_realtime: return run_realtime_command(args.today)`.

- [ ] **Step 2: Create `scripts/run-realtime-sync.ps1`**

Script mínimo (espelhar `run-daily-sync.ps1`): resolve `backend/.venv/Scripts/python.exe`, `Push-Location backend`, executa `& $pythonPath 'main.py' '--sync-realtime'`, `Pop-Location`. Sem `@PythonArguments` extras.

- [ ] **Step 3: Verificar que a CLI carrega (sem bater no Oracle ainda)**

Run: `cd backend && .venv/Scripts/python main.py --help`
Expected: a ajuda lista `--sync-realtime` sem erro de import.

- [ ] **Step 4: Commit**

```bash
git add backend/src/app/controller.py scripts/run-realtime-sync.ps1
git commit -m "feat(realtime): comando --sync-realtime e script de agendamento"
```

---

### Task 4: Helper puro do frontend (`utils/realtime.js`)

**Files:**
- Create: `frontend/src/utils/realtime.js`
- Test: `frontend/tests/realtime.test.mjs`

**Interfaces:**
- Consumes: `getDetails(snapshot)` (`src/utils/snapshot.js`).
- Produces: `getRealtimeNetwork(snapshot) -> object|null`; `getRealtimeStoreRows(snapshot) -> Array`; `attainedPercent(current, previous) -> number|null`; `getRealtimeUpdatedAt(snapshot) -> string|null`.

- [ ] **Step 1: Write the failing test**

```js
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { getRealtimeStoreRows, getRealtimeNetwork, attainedPercent, getRealtimeUpdatedAt } from '../src/utils/realtime.js'

const snap = {
  updated_at: '2026-12-02T10:05:00Z',
  details: {
    network: { current_value: 662.58, previous_value: 6000, difference_value: -5337.42, variation_percent: -88.96 },
    stores: [
      { store_code: '033', store_name: 'PRIMOR 05', current_value: 361.86, previous_value: 1000, difference_value: -638.14, variation_percent: -63.8, sectors: [{ name: 'ACOUGUE', current_value: 361.86, previous_value: 1000 }] },
      { store_code: '212', store_name: 'PRIMOR 02', current_value: 300.72, previous_value: 1000, difference_value: -699.28, variation_percent: -69.9, sectors: [] },
    ],
  },
}

test('ordena as lojas na ordem canônica e calcula % atingido', () => {
  const rows = getRealtimeStoreRows(snap)
  assert.equal(rows[0].store_code, '212') // 212 vem antes de 033 na ordem canônica
  assert.equal(rows[1].store_code, '033')
  assert.equal(rows[0].attained_percent, 30.1) // 300.72/1000*100
  assert.deepEqual(rows[1].sectors[0].name, 'ACOUGUE')
})

test('rede e updated_at', () => {
  assert.equal(getRealtimeNetwork(snap).current_value, 662.58)
  assert.equal(getRealtimeUpdatedAt(snap), '2026-12-02T10:05:00Z')
})

test('snapshot nulo não quebra', () => {
  assert.deepEqual(getRealtimeStoreRows(null), [])
  assert.equal(getRealtimeNetwork(null), null)
})

test('attainedPercent com anterior zero', () => {
  assert.equal(attainedPercent(100, 0), null)
  assert.equal(attainedPercent(300.72, 1000), 30.1)
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend && node --test tests/realtime.test.mjs`
Expected: FAIL (módulo inexistente).

- [ ] **Step 3: Implement `frontend/src/utils/realtime.js`**

- `attainedPercent(current, previous)`: `previous > 0 ? Math.round((current / previous) * 1000) / 10 : null`.
- `getRealtimeStoreRows(snapshot)`: lê `getDetails(snapshot)?.stores`; para cada loja devolve os campos + `attained_percent` e `sectors`; ordena por `STORE_ORDER = ['307','212','600','120','033','018']` (padronizar `store_code` com `padStart(3,'0')`). `null`/sem details → `[]`.
- `getRealtimeNetwork(snapshot)`: `getDetails(snapshot)?.network ?? null`, acrescentando `attained_percent`.
- `getRealtimeUpdatedAt(snapshot)`: `snapshot?.updated_at ?? null`.

- [ ] **Step 4: Run test to verify it passes**

Run: `cd frontend && node --test tests/realtime.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/utils/realtime.js frontend/tests/realtime.test.mjs
git commit -m "feat(realtime): helper de leitura do snapshot tempo real"
```

---

### Task 5: Serviço, página e ligação no menu/rotas

**Files:**
- Modify: `frontend/src/services/sales.js`
- Create: `frontend/src/pages/TempoRealPage.jsx`
- Modify: `frontend/src/App.jsx`
- Modify: `frontend/src/auth/permissions.js`
- Modify: `frontend/src/components/AppShell.jsx`

**Interfaces:**
- Consumes: `getLatestSnapshot` (`services/sales.js`); `getRealtimeStoreRows`/`getRealtimeNetwork`/`getRealtimeUpdatedAt` (Task 4); `useAsyncData` (`hooks/useAsyncData`); `LoadingState`/`ErrorState`/`EmptyState` (`components/States`).
- Produces: `getRealtimeSnapshot()`; rota `/tempo-real`; permissão `vendaTempoReal`; item de menu depois de Eventos.

- [ ] **Step 1: Serviço** — em `services/sales.js`, adicionar `export async function getRealtimeSnapshot() { return getLatestSnapshot({ type: 'REALTIME', slug: 'tempo-real' }) }`.

- [ ] **Step 2: Permissão** — em `auth/permissions.js`: adicionar `vendaTempoReal` a cada perfil (`admin: true`, `gerencia: true`, `prevencao: false`, `atendimento: false`); adicionar `{ path: '/tempo-real', permission: 'vendaTempoReal' }` ao `ROUTE_PERMISSIONS`.

- [ ] **Step 3: Rota** — em `App.jsx`: `const TempoRealPage = lazy(() => import('./pages/TempoRealPage'))`; `<Route path="/tempo-real" element={<ProtectedRoute permission="vendaTempoReal"><TempoRealPage /></ProtectedRoute>} />`.

- [ ] **Step 4: Menu** — em `components/AppShell.jsx`: importar um ícone de "ao vivo" do `lucide-react` (ex.: `Radio`); inserir, **logo após o item de Eventos** no array `NAV`, `{ to: "/tempo-real", label: "Venda em Tempo Real", initial: "TR", tone: "daily", icon: Radio, permission: "vendaTempoReal", isNew: true }`. (Não mexer em `navigationSections.js`: a rota não está no `HIDDEN_ROUTES`, então cai no bloco "Relatórios" e aparece depois de Eventos.)

- [ ] **Step 5: Página** — criar `TempoRealPage.jsx`:
  - `useAsyncData(getRealtimeSnapshot, [])` → `{ data, loading, error, refresh }`.
  - Polling: `useEffect` com `setInterval(refresh, 60000)` e `refresh` ao focar a aba (`visibilitychange`), limpando no unmount.
  - Estados: `LoadingState` enquanto `loading && !data`; `ErrorState` se `error && !data`; `EmptyState` ("Ainda não há venda de hoje sincronizada.") se `!data`.
  - Cabeçalho: título "Venda em Tempo Real", subtítulo com as datas (`current_end` × `previous_end`) e "atualizado às HH:MM" de `getRealtimeUpdatedAt`.
  - Rede: faturamento de hoje × ano passado (dia inteiro), diferença e `attained_percent`.
  - Lista de lojas (`getRealtimeStoreRows`): cada linha mostra faturamento de hoje, ano passado, diferença, % atingido. Clicar na loja alterna um estado local `expanded` (ex.: `Set` de store_code) que revela os `sectors` daquela loja com o mesmo comparativo. Setores começam escondidos.
  - Formatação de moeda: reaproveitar o mesmo util de formatação já usado nas outras telas (ex.: o helper de `Intl.NumberFormat` que o projeto usa; se não houver export, criar local simples).

- [ ] **Step 6: Build** — garantir que compila e os testes passam.

Run: `cd frontend && node --test tests/realtime.test.mjs && npm run build`
Expected: testes PASS e build sem erro.

- [ ] **Step 7: Commit**

```bash
git add frontend/src/services/sales.js frontend/src/pages/TempoRealPage.jsx frontend/src/App.jsx frontend/src/auth/permissions.js frontend/src/components/AppShell.jsx
git commit -m "feat(realtime): página Venda em Tempo Real + menu e permissão"
```

---

### Task 6: Verificação ponta a ponta (dado vivo real)

**Files:** nenhum (verificação).

- [ ] **Step 1:** Com o movimento de hoje rolando (horário comercial), rodar uma vez: `cd backend && .venv/Scripts/python main.py --sync-realtime`. Esperado: `status PASS`, `current_value` ≈ ao Flash por Loja do momento.
- [ ] **Step 2:** Conferir no Supabase que existe uma linha `snapshot_type='REALTIME'`, `slug='tempo-real'` com `current_end` = hoje.
- [ ] **Step 3:** `cd frontend && npm run dev`, abrir `/tempo-real`, confirmar: lista das 6 lojas, faturamento de hoje × ano passado, setores escondidos que abrem ao clicar, e "atualizado às HH:MM".
- [ ] **Step 4:** (Ops, fora do código) Registrar a tarefa no Windows Task Scheduler chamando `scripts/run-realtime-sync.ps1` a cada 1 min, janela 06:00–23:59. Decisão do Hélio: eu preparo o comando `schtasks` pronto para ele rodar.

## Notas de execução
- A primeira carga: o `--sync-realtime` só funciona de verdade com movimento no dia; de madrugada/zerado ele grava 0 × ano passado (correto).
- O job das 5h e os demais sync continuam intocados; este é um processo separado.
