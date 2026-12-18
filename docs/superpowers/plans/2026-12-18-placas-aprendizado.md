# Placas que Aprendem — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fazer o Cartaz Rápido interpretar as placas com dicionários (tipos/marcas) e memória exata que aprendem com as correções do operador, subindo o acerto de linha-100%-certa de ~41% para perto de 100%.

**Architecture:** O parser posicional atual vira orientado a dados: consulta, em ordem, (1) memória exata por produto, (2) dicionários `tipos`/`marcas`, (3) heurística base como fallback. Dicionários aprendidos vivem no Supabase (escrita ao vivo na impressão); a memória exata vive num JSON versionado no repositório (GitHub). A tela carrega os dicionários na montagem e registra correções no clique de imprimir.

**Tech Stack:** React/Vite (frontend), Supabase JS client, `node:test` (test runner já usado em `posterParser.test.js`).

**Spec:** `docs/superpowers/specs/2026-12-18-placas-aprendizado-design.md`

## Global Constraints

- Oracle é somente leitura; nada aqui toca Oracle.
- Escrita em produção no Supabase (migração, RLS, seed) só com aval explícito do Hélio — pausar antes de aplicar.
- Site estático (GitHub Pages): memória exata é lida do bundle; nunca se grava no GitHub ao vivo.
- Não alterar o layout/visual da placa nem o fluxo de impressão existente.
- Testes com `node --test` (padrão do repo). Normalização de chave: maiúsculas pt-BR, sem acento, espaços colapsados.
- Parser base (`parseProduct.js`) permanece como fallback; não reescrever do zero.

## Review Focus

- **Subdescrição sem marca conhecida** (Açafrão, Ameixa, Pão Francês): deve ficar **vazia** e o resto ir pro complemento, não chutar a 2ª palavra. — Task 1.
- **Marca de várias palavras** (NATURAL LIFE, MAX TITANIUM, FORNO DE MINAS): casar a marca mais longa, não só o 1º token. — Task 1.
- **Gramatura "UNIDADE" e faixa** ("520 g / 530 g"): reconhecer como gramatura; preço em faixa ("5,99 a 39,90") não pode virar "39,90". — Task 2.
- **Memória exata com preço diferente**: produto conhecido cujo preço mudou deve casar na memória (chave ignora preço) e manter o preço novo. — Task 3.
- **Supabase indisponível/offline**: a interpretação continua funcionando com memória exata (bundle) + fallback; a tela não quebra. — Task 5.

---

## Task 1: Parser orientado a dados (tipos/marcas + regra de subdescrição)

**Files:**
- Modify: `frontend/src/poster-engine/parseProduct.js`
- Test: `frontend/src/poster-engine/parseProduct.dicionario.test.js` (criar)

**Interfaces:**
- Produces: `setPlacasDicionario({ tipos: string[], marcas: string[] })` — registra os dicionários (chaves já normalizadas) consultados por `parseProductLine`. Chamar com `{tipos:[],marcas:[]}` limpa.
- Produces: `parseProductLine(line, index)` inalterado na assinatura e no formato de saída (`{id,description,subdescription,complement,unit,price}`), mas agora consulta o dicionário registrado antes da heurística; mantém `COMPOUND_DESCRIPTIONS`/`COMPOUND_SUBDESCRIPTIONS` embutidos como semente de fallback.

Regra de divisão quando há dicionário: `description` = maior sequência de `tipos` casada no início (senão 1 token); `subdescription` = maior sequência de `marcas` casada logo após a descrição (senão **vazia**); `complement` = o resto. Preço e gramatura seguem a extração atual.

- [ ] **Step 1: Escrever os testes que falham**

```js
// usa setPlacasDicionario com as marcas/tipos do gabarito
test('marca conhecida vira subdescrição; resto é complemento', () => {
  setPlacasDicionario({ tipos: ['ACUCAR MASCAVO'], marcas: ['NATURAL LIFE'] })
  const p = parseProductLine('Açúcar Mascavo Natural Life 1 kg 7,49')
  assert.equal(p.description, 'AÇÚCAR MASCAVO')
  assert.equal(p.subdescription, 'NATURAL LIFE')
  assert.equal(p.complement, '')
  // gramatura não é asserida aqui (é tema da Task 2)
})
test('sem marca conhecida: subdescrição vazia, resto no complemento', () => {
  setPlacasDicionario({ tipos: [], marcas: [] })
  const p = parseProductLine('Açafrão Puro Natural KG 59,90')
  assert.equal(p.description, 'AÇAFRÃO')
  assert.equal(p.subdescription, '')
  assert.equal(p.complement, 'PURO NATURAL')
})
test('tipo composto é respeitado', () => {
  setPlacasDicionario({ tipos: ['BARRA DE CEREAL'], marcas: ['NUTRY'] })
  const p = parseProductLine('Barra de Cereal Nutry 22 g 1,89')
  assert.equal(p.description, 'BARRA DE CEREAL')
  assert.equal(p.subdescription, 'NUTRY')
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd frontend && node --test src/poster-engine/parseProduct.dicionario.test.js`
Expected: FAIL (`setPlacasDicionario` não existe).

- [ ] **Step 3: Implementar `setPlacasDicionario` e a consulta no parser**

Adicionar registro de módulo (`let registry = {tipos:[],marcas:[]}`). Em `splitProductName`, quando houver dicionário, casar tipo mais longo no início e marca mais longa após; subdescrição vazia se nenhuma marca casar. Normalizar entradas e tokens com a função de normalização existente (`normalizedToken`). Mesclar com `COMPOUND_*` embutidos.

- [ ] **Step 4: Rodar e ver passar**

Run: `cd frontend && node --test src/poster-engine/parseProduct.dicionario.test.js`
Expected: PASS

- [ ] **Step 5: Rodar o harness do gabarito e registrar o número**

Run: `node C:/Users/Usuario/AppData/Local/Temp/claude/s/569198412929/scratchpad/harness.mjs` (adaptar para injetar os dicionários da semente antes de medir).
Expected: linha-100%-certa com dicionários **≥ 85%** (contra 41% hoje). Registrar o valor na ledger.

- [ ] **Step 6: Rodar a suíte existente (sem regressão)**

Run: `cd frontend && node --test src/**/*.test.js` (ou o comando de teste do repo)
Expected: PASS, incluindo `posterParser.test.js`.

- [ ] **Step 7: Commit**

```bash
git add frontend/src/poster-engine/parseProduct.js frontend/src/poster-engine/parseProduct.dicionario.test.js
git commit -m "placas: parser orientado a dados (tipos/marcas, subdescrição marca-ou-vazia)"
```

---

## Task 2: Gramatura UNIDADE e faixas; preço em faixa

**Files:**
- Modify: `frontend/src/poster-engine/parseProduct.js`
- Test: `frontend/src/poster-engine/parseProduct.gramatura.test.js` (criar)

**Interfaces:**
- Consumes: parser da Task 1.
- Produces: `UNIT_NAME_PATTERN` passa a reconhecer `unidade|unid`; extração de gramatura aceita faixa `A / B` quando ambos são gramaturas; extração de preço preserva faixa `X a Y` como texto único.

- [ ] **Step 1: Escrever os testes que falham**

```js
test('UNIDADE é reconhecida como gramatura', () => {
  const p = parseProductLine('Sandália Havaianas Slim Básica Unidade 29,90')
  assert.equal(p.unit, 'UNIDADE')
  assert.equal(p.price, '29,90')
})
test('faixa de gramatura permanece inteira', () => {
  const p = parseProductLine('Passata de Tomate Saciali Rústica / Especial 520 g / 530 g 14,99')
  assert.equal(p.unit, '520G / 530G')
})
test('preço em faixa não é cortado', () => {
  const p = parseProductLine('Flores / Plantas Antúrio Unidade 5,99 a 39,90')
  assert.equal(p.price, '5,99 a 39,90')
})
```

- [ ] **Step 2: Rodar e ver falhar** — Run: `cd frontend && node --test src/poster-engine/parseProduct.gramatura.test.js` · Expected: FAIL
- [ ] **Step 3: Implementar** os ajustes de padrão (unidade; faixa de gramatura; faixa de preço).
- [ ] **Step 4: Rodar e ver passar** — Expected: PASS
- [ ] **Step 5: Suíte sem regressão** — Run: `cd frontend && node --test src/**/*.test.js` · Expected: PASS
- [ ] **Step 6: Commit**

```bash
git add frontend/src/poster-engine/parseProduct.js frontend/src/poster-engine/parseProduct.gramatura.test.js
git commit -m "placas: gramatura UNIDADE/faixa e preço em faixa"
```

---

## Task 3: Memória exata (JSON versionado) + loader + precedência

**Files:**
- Create: `frontend/src/data/placas-memoria.json` (semeado do gabarito — 171 entradas; copiar de `scratchpad/seed-memoria.json`)
- Create: `frontend/src/poster-engine/placasMemoria.js`
- Modify: `frontend/src/poster-engine/parseProduct.js` (consultar memória antes da heurística)
- Test: `frontend/src/poster-engine/placasMemoria.test.js` (criar)

**Interfaces:**
- Produces: `chaveProduto(line) -> string` (normaliza a linha sem o preço).
- Produces: `aplicarMemoria(line, index) -> parsed | null` (retorna layout salvo com o **preço da linha atual**, ou null).
- `parseProductLine` chama `aplicarMemoria` primeiro; se não-nulo, usa-o.

- [ ] **Step 1: Escrever os testes que falham**

```js
test('produto na memória sai com layout salvo e preço novo', () => {
  // 'ACUCAR MASCAVO NATURAL LIFE 1 KG' está na memória
  const p = parseProductLine('Açúcar Mascavo Natural Life 1 kg 9,99')
  assert.equal(p.subdescription, 'NATURAL LIFE')
  assert.equal(p.complement, '')
  assert.equal(p.price, '9,99') // preço da linha, não o salvo
})
test('produto fora da memória retorna null em aplicarMemoria', () => {
  assert.equal(aplicarMemoria('Produto Inexistente Xyz 1 kg 1,00'), null)
})
```

- [ ] **Step 2: Rodar e ver falhar** · Expected: FAIL
- [ ] **Step 3: Implementar** `chaveProduto`, `aplicarMemoria`, e o JSON de memória; ligar a precedência no parser.
- [ ] **Step 4: Rodar e ver passar** · Expected: PASS
- [ ] **Step 5: Harness com memória = 171/171 (100%)** — Run: harness adaptado · Expected: linha-100%-certa = 100% com memória ativa.
- [ ] **Step 6: Commit**

```bash
git add frontend/src/data/placas-memoria.json frontend/src/poster-engine/placasMemoria.js frontend/src/poster-engine/parseProduct.js frontend/src/poster-engine/placasMemoria.test.js
git commit -m "placas: memória exata por produto (JSON versionado) com precedência"
```

---

## Task 4: Derivar correções (função pura) do base × final

**Files:**
- Create: `frontend/src/poster-engine/placasAprendizado.js`
- Test: `frontend/src/poster-engine/placasAprendizado.test.js` (criar)

**Interfaces:**
- Consumes: `parseProductLine` (base), `chaveProduto` (Task 3).
- Produces: `derivarCorrecoes(rawLine, finalFields) -> { tipos: {chave,exibicao}[], marcas: {chave,exibicao}[], memoria: {chave, layout} | null }`. Compara o parse-base da `rawLine` (com dicionário **vazio**) contra `finalFields` editados; se a descrição final é composta e difere da base → novo tipo; se a subdescrição final não é vazia e a base não a pegou → nova marca; sempre devolve a entrada de memória para a fila de PR.

- [ ] **Step 1: Escrever os testes que falham**

```js
test('correção ensina tipo e marca novos', () => {
  const r = derivarCorrecoes('Açúcar Mascavo Natural Life 1 kg 7,49',
    { description: 'AÇÚCAR MASCAVO', subdescription: 'NATURAL LIFE', complement: '', unit: '1KG' })
  assert.deepEqual(r.tipos, [{ chave: 'ACUCAR MASCAVO', exibicao: 'AÇÚCAR MASCAVO' }])
  assert.deepEqual(r.marcas, [{ chave: 'NATURAL LIFE', exibicao: 'NATURAL LIFE' }])
  assert.equal(r.memoria.chave, 'ACUCAR MASCAVO NATURAL LIFE 1 KG') // chaveProduto(rawLine) sem o preço
})
test('sem mudança real não ensina nada', () => {
  setPlacasDicionario({ tipos: [], marcas: [] })
  const r = derivarCorrecoes('Café Pilão 500 g 9,99',
    { description: 'CAFÉ', subdescription: 'PILÃO', complement: '', unit: '500G' })
  assert.equal(r.tipos.length, 0)
})
```

- [ ] **Step 2: Rodar e ver falhar** · Expected: FAIL
- [ ] **Step 3: Implementar** `derivarCorrecoes`.
- [ ] **Step 4: Rodar e ver passar** · Expected: PASS
- [ ] **Step 5: Commit**

```bash
git add frontend/src/poster-engine/placasAprendizado.js frontend/src/poster-engine/placasAprendizado.test.js
git commit -m "placas: derivar correções (tipo/marca/memória) do base × final"
```

---

## Task 5: Supabase (dados) + fiação na CartazesPage

**Files:**
- Create: `frontend/src/services/placasDicionario.js` (acesso Supabase)
- Create: `supabase/migrations/<ts>_placas_dicionario.sql` (migração + RLS) — **aplicar só com aval**
- Modify: `frontend/src/pages/CartazesPage.jsx` (carregar dicionário na montagem; guardar `rawLine`; registrar correção na impressão)
- Modify: `frontend/src/poster-engine/parseProduct.js` (anexar `rawLine` ao produto)
- Test: `frontend/src/services/placasDicionario.test.js` (criar; client Supabase mockado)

**Interfaces:**
- Consumes: `setPlacasDicionario` (T1), `derivarCorrecoes` (T4).
- Produces: `carregarDicionario() -> Promise<{tipos,marcas}>` (lê `placas_dicionario`; em erro, resolve `{tipos:[],marcas:[]}`).
- Produces: `registrarCorrecoes(correcoes, loja) -> Promise<void>` (upsert em `placas_dicionario`, incrementa `confirmacoes`; engole erro sem quebrar impressão).
- CartazesPage: `useEffect` de montagem chama `carregarDicionario()` → `setPlacasDicionario(...)`. `parseProductLine` passa a incluir `rawLine`. `printPosters`/`printCurrentSheet` chamam `registrarCorrecoes(derivarCorrecoes(rawLine, campos))` por produto e anexam a memória à fila de PR (log/export).

- [ ] **Step 1: Escrever o teste que falha (serviço, client mockado)**

```js
test('carregarDicionario resolve vazio quando o Supabase falha', async () => {
  const fakeClient = { from: () => ({ select: () => Promise.reject(new Error('offline')) }) }
  const d = await carregarDicionario(fakeClient)
  assert.deepEqual(d, { tipos: [], marcas: [] })
})
```

- [ ] **Step 2: Rodar e ver falhar** · Expected: FAIL
- [ ] **Step 3: Implementar** `placasDicionario.js` (carregar/registrar), tolerante a falha.
- [ ] **Step 4: Rodar e ver passar** · Expected: PASS
- [ ] **Step 5: Escrever a migração** `placas_dicionario` (colunas do design; índice único `(categoria,chave)`; RLS: select/upsert para `authenticated`). **NÃO aplicar sem aval do Hélio.**
- [ ] **Step 6: Fiar na CartazesPage** — montagem carrega dicionário; `rawLine` no produto; impressão registra correções (tolerante a erro). Verificação manual: colar 3 produtos, editar, imprimir, confirmar upsert (com aval) ou log em modo local.
- [ ] **Step 7: Suíte sem regressão** — Run: `cd frontend && node --test src/**/*.test.js` · Expected: PASS
- [ ] **Step 8: Commit** (migração incluída, não aplicada)

```bash
git add frontend/src/services/placasDicionario.js frontend/src/services/placasDicionario.test.js supabase/migrations/*_placas_dicionario.sql frontend/src/pages/CartazesPage.jsx frontend/src/poster-engine/parseProduct.js
git commit -m "placas: dicionário no Supabase + fiação de carga/aprendizado na tela"
```

---

## Semente (dados prontos)

- `scratchpad/seed-tipos.json` (68) e `seed-marcas.json` (111): seed do Supabase `placas_dicionario` (categoria `tipo`/`marca`) — aplicar com aval.
- `scratchpad/seed-memoria.json` (171): origem de `frontend/src/data/placas-memoria.json`.
