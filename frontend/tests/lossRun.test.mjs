import test from 'node:test'
import assert from 'node:assert/strict'
import { aggregateLossRows, buildLossRunResult, lossPeriodKey } from '../src/utils/lossRun.js'

function row(code, lossCur, salesCur, lossPrev, salesPrev) {
  return {
    store_code: code,
    store_name: `LOJA ${code}`,
    current_total_value: lossCur,
    previous_total_value: lossPrev,
    current_sales_value: salesCur,
    previous_sales_value: salesPrev,
    current_record_count: 1,
    previous_record_count: 1,
    current_loss_quantity: 2,
    previous_loss_quantity: 1,
    run_id: 'live-x',
    // Sem details: sanitizeLossRow devolve a linha intacta (não recalcula totais).
  }
}

const PERIOD = {
  current_start: '2026-12-01',
  current_end: '2026-12-05',
  previous_start: '2025-12-01',
  previous_end: '2025-12-05',
}

test('aggregateLossRows soma perdas/vendas e calcula % e variações', () => {
  const totals = aggregateLossRows([
    row('307', 150, 7000, 100, 5600),
    row('212', 50, 3000, 40, 2400),
  ])
  assert.equal(totals.current_total_value, 200)
  assert.equal(totals.previous_total_value, 140)
  assert.equal(totals.current_sales_value, 10000)
  // 200/10000 = 2,0%
  assert.ok(Math.abs(totals.current_loss_sales_percent - 2) < 1e-9)
  // variação da perda: (200-140)/140
  assert.ok(Math.abs(totals.loss_variation_percent - ((200 - 140) / 140) * 100) < 1e-9)
})

test('buildLossRunResult: shape de getLatestLossRun, com lojas faltantes', () => {
  const result = buildLossRunResult([row('307', 150, 7000, 100, 5600)], PERIOD, {
    requestedPeriod: 'live:2026-12-01..2026-12-05',
  })
  assert.equal(result.current_start, '2026-12-01')
  assert.equal(result.previous_end, '2025-12-05')
  assert.equal(result.period_key, lossPeriodKey(PERIOD))
  assert.equal(result.requested_period, 'live:2026-12-01..2026-12-05')
  // 1 de 6 lojas → incompleto, 5 faltando
  assert.equal(result.complete, false)
  assert.equal(result.missing_stores.length, 5)
  assert.ok(result.missing_stores.includes('212'))
  assert.equal(result.totals.current_total_value, 150)
  assert.equal(result.rows.length, 1)
})

test('buildLossRunResult: seis lojas → completo', () => {
  const codes = ['307', '212', '600', '120', '033', '018']
  const result = buildLossRunResult(
    codes.map((c) => row(c, 10, 1000, 8, 900)),
    PERIOD,
  )
  assert.equal(result.complete, true)
  assert.equal(result.missing_stores.length, 0)
  assert.equal(result.totals.current_total_value, 60)
})
