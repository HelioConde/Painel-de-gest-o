import test from 'node:test'
import assert from 'node:assert/strict'
import { rollupEfetividade } from '../src/utils/tabloidEfetividade.js'

test('rollupEfetividade: participação por loja e rede, ordenado por venda', () => {
  const r = rollupEfetividade([
    { store_code: '307', venda_tab: 200, venda_total: 1000, produtos: 396 },
    { store_code: '033', venda_tab: 450, venda_total: 3000, produtos: 499 },
  ])
  // rede: 650 / 4000 = 16,25%
  assert.ok(Math.abs(r.rede.participacao - 650 / 4000) < 1e-9)
  assert.equal(r.rede.vendaTab, 650)
  assert.equal(r.rede.vendaTotal, 4000)
  // ordenado por venda_tab desc: 033 (450) antes de 307 (200)
  assert.deepEqual(r.lojas.map((l) => l.store_code), ['033', '307'])
  assert.ok(Math.abs(r.lojas[0].participacao - 450 / 3000) < 1e-9)
  assert.equal(r.lojas[1].produtos, 396)
})

test('rollupEfetividade: total zero vira participação null (sem divisão por zero)', () => {
  const r = rollupEfetividade([{ store_code: '1', venda_tab: 0, venda_total: 0, produtos: 0 }])
  assert.equal(r.lojas[0].participacao, null)
  assert.equal(r.rede.participacao, null)
})

test('rollupEfetividade: sem linhas não quebra', () => {
  const r = rollupEfetividade([])
  assert.equal(r.rede.vendaTab, 0)
  assert.equal(r.rede.participacao, null)
  assert.deepEqual(r.lojas, [])
})
