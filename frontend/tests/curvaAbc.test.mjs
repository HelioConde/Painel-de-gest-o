import test from 'node:test'
import assert from 'node:assert/strict'
import { montarResumoAbc, totalSemGiro } from '../src/utils/curvaAbc.js'

test('montarResumoAbc: monta classes, totais e tolera classe ausente', () => {
  // Só A e C vieram (B sem linha) — B deve virar zeros, não quebrar.
  const r = montarResumoAbc([
    { classe: 'A', produtos: 1001, venda: 2561420.29, pct_venda: 0.8 },
    { classe: 'C', produtos: 4094, venda: 160139.73, pct_venda: 0.05 },
  ])
  assert.equal(r.A.produtos, 1001)
  assert.equal(r.A.venda, 2561420.29)
  assert.equal(r.A.pct, 0.8)
  assert.deepEqual(r.B, { produtos: 0, venda: 0, pct: 0 })
  assert.equal(r.C.produtos, 4094)
  assert.equal(r.totalProdutos, 1001 + 4094)
  assert.ok(Math.abs(r.totalVenda - (2561420.29 + 160139.73)) < 1e-6)
})

test('montarResumoAbc: sem linhas vira tudo zero', () => {
  const r = montarResumoAbc([])
  assert.deepEqual(r.A, { produtos: 0, venda: 0, pct: 0 })
  assert.equal(r.totalProdutos, 0)
  assert.equal(r.totalVenda, 0)
})

test('totalSemGiro: soma produtos e dinheiro/mês parado', () => {
  const r = totalSemGiro([
    { venda_media_mes: 14519.43 },
    { venda_media_mes: 4994.11 },
    { venda_media_mes: null }, // linha defeituosa não quebra
  ])
  assert.equal(r.produtos, 3)
  assert.ok(Math.abs(r.vendaMesParado - (14519.43 + 4994.11)) < 1e-6)
})
