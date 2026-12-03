import test from 'node:test'
import assert from 'node:assert/strict'
import { variacaoPercent, rollupSetores, SETORES_OCULTOS } from '../src/utils/vendaSetor.js'

test('variacaoPercent: calcula e protege divisão por zero', () => {
  assert.equal(variacaoPercent(110, 100), 10)
  assert.equal(variacaoPercent(90, 100), -10)
  assert.equal(variacaoPercent(150, 100), 50)
  assert.equal(variacaoPercent(50, 0), null)
  assert.equal(variacaoPercent(0, 0), null)
  assert.equal(variacaoPercent(10, null), null)
})

test('SETORES_OCULTOS inclui os setores fantasma', () => {
  for (const s of ['ADM PATRIMONIAL', 'SERVICO', 'PRODUCAO/ACESSORIOS', 'PEIXARIA']) {
    assert.ok(SETORES_OCULTOS.includes(s), `faltou ${s}`)
  }
})

const MES_ATUAL = '2026-11-01'
const MES_ANT = '2025-11-01'
const rows = [
  { store_code: '307', sector_name: 'ACOUGUE', month_start: MES_ATUAL, gross_sales: 100 },
  { store_code: '307', sector_name: 'ACOUGUE', month_start: MES_ANT, gross_sales: 80 },
  { store_code: '212', sector_name: 'ACOUGUE', month_start: MES_ATUAL, gross_sales: 200 },
  { store_code: '212', sector_name: 'ACOUGUE', month_start: MES_ANT, gross_sales: 250 },
  { store_code: '307', sector_name: 'BEBIDA', month_start: MES_ATUAL, gross_sales: 50 },
  { store_code: '307', sector_name: 'BEBIDA', month_start: MES_ANT, gross_sales: 40 },
  { store_code: '307', sector_name: 'PEIXARIA', month_start: MES_ATUAL, gross_sales: 5 },
  { store_code: '120', sector_name: 'SUSHI', month_start: MES_ATUAL, gross_sales: 30 },
]

test('rollupSetores: oculta fantasma, soma rede, ordena e protege nulos', () => {
  const r = rollupSetores(rows, { mesAtual: MES_ATUAL, mesAnterior: MES_ANT })

  assert.ok(!r.setores.find((s) => s.sector_name === 'PEIXARIA'), 'PEIXARIA deveria estar oculto')

  assert.equal(r.rede.atual, 380)
  assert.equal(r.rede.anterior, 370)

  assert.deepEqual(r.setores.map((s) => s.sector_name), ['ACOUGUE', 'BEBIDA', 'SUSHI'])

  const ac = r.setores[0]
  assert.equal(ac.atual, 300)
  assert.equal(ac.anterior, 330)
  assert.ok(ac.variacao < 0)
  assert.deepEqual(ac.lojas.map((l) => l.store_code), ['212', '307'])
  assert.ok(Math.abs(ac.participacao - (300 / 380) * 100) < 1e-9)

  const su = r.setores.find((s) => s.sector_name === 'SUSHI')
  assert.equal(su.variacao, null)
  assert.equal(su.lojas[0].variacao, null)

  const totalPart = r.setores.reduce((a, s) => a + s.participacao, 0)
  assert.ok(Math.abs(totalPart - 100) < 1e-9)
})

test('rollupSetores: ano anterior ausente vira null (≠ zero real)', () => {
  // Sem nenhuma linha do mês anterior → "não há dado", não "vendeu zero".
  const semAnterior = rollupSetores(
    [{ store_code: '307', sector_name: 'ACOUGUE', month_start: MES_ATUAL, gross_sales: 100 }],
    { mesAtual: MES_ATUAL, mesAnterior: MES_ANT },
  )
  assert.equal(semAnterior.setores[0].anterior, null)
  assert.equal(semAnterior.setores[0].lojas[0].anterior, null)
  assert.equal(semAnterior.rede.anterior, null)
  assert.equal(semAnterior.setores[0].variacao, null)

  // Uma linha do ano anterior valendo 0 é um zero real → fica 0, não null.
  const zeroReal = rollupSetores(
    [
      { store_code: '307', sector_name: 'ACOUGUE', month_start: MES_ATUAL, gross_sales: 100 },
      { store_code: '307', sector_name: 'ACOUGUE', month_start: MES_ANT, gross_sales: 0 },
    ],
    { mesAtual: MES_ATUAL, mesAnterior: MES_ANT },
  )
  assert.equal(zeroReal.setores[0].anterior, 0)
})

test('rollupSetores: fantasma oculto mesmo com acento/caixa/espaço', () => {
  const rows = [
    { store_code: '307', sector_name: ' peixaria ', month_start: MES_ATUAL, gross_sales: 5 },
    { store_code: '307', sector_name: 'SERVIÇO', month_start: MES_ATUAL, gross_sales: 9 },
    { store_code: '307', sector_name: 'ACOUGUE', month_start: MES_ATUAL, gross_sales: 50 },
  ]
  const r = rollupSetores(rows, { mesAtual: MES_ATUAL, mesAnterior: MES_ANT })
  assert.deepEqual(r.setores.map((s) => s.sector_name), ['ACOUGUE'])
})

test('rollupSetores: tudo zero não quebra', () => {
  const z = rollupSetores(
    [{ store_code: '307', sector_name: 'ACOUGUE', month_start: MES_ATUAL, gross_sales: 0 }],
    { mesAtual: MES_ATUAL, mesAnterior: MES_ANT },
  )
  assert.equal(z.rede.atual, 0)
  assert.equal(z.setores[0].participacao, 0)
  assert.equal(z.setores[0].variacao, null)
})
