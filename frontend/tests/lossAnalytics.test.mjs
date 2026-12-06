import test from 'node:test'
import assert from 'node:assert/strict'
import {
  buildStoreBenchmark,
  buildStoreSectorMatrix,
  buildLossAlerts,
} from '../src/utils/lossAnalytics.js'

// --- Fixtures: duas lojas com setores/produtos, no shape de loss_period_snapshots ---

function sector(name, lossValue, salesValue, products) {
  return {
    name,
    reported_totals: { total_value: lossValue },
    calculated_monetary_totals: { total_value: lossValue },
    sales_context: { sales_value: salesValue },
    mips: [{ name: `PERDA ${name}`, products }],
    top_losses: products,
  }
}

function row(code, name, lossVal, salesVal, prevLossVal, prevSalesVal, sectors) {
  return {
    store_code: code,
    store_name: name,
    current_total_value: lossVal,
    current_sales_value: salesVal,
    previous_total_value: prevLossVal,
    previous_sales_value: prevSalesVal,
    current_loss_sales_percent: salesVal ? (lossVal / salesVal) * 100 : null,
    previous_loss_sales_percent: prevSalesVal ? (prevLossVal / prevSalesVal) * 100 : null,
    loss_variation_percent: prevLossVal ? ((lossVal - prevLossVal) / prevLossVal) * 100 : null,
    details: { current: { sectors }, previous: { sectors: [] } },
  }
}

const ROWS = [
  // 307: perda 10.000 / venda 500.000 = 2,0% ; ano anterior 5.000 -> +100% (pico YoY)
  row('307', 'PRIMOR 01', 10000, 500000, 5000, 480000, [
    sector('ACOUGUE', 8000, 100000, [
      { product_code: 21, product_name: 'PATINHO', total_value: 6000, loss_quantity: 100 },
      { product_code: 22, product_name: 'COSTELA', total_value: 2000, loss_quantity: 50 },
    ]),
    sector('ROTISSERIA', 2000, 50000, [
      { product_code: 30, product_name: 'FRANGO ASSADO', total_value: 2000, loss_quantity: 30 },
    ]),
  ]),
  // 212: perda 3.000 / venda 600.000 = 0,5% ; ano anterior 2.900 -> +3,4% (sem pico)
  row('212', 'PRIMOR 02', 3000, 600000, 2900, 580000, [
    sector('ACOUGUE', 3000, 200000, [
      { product_code: 40, product_name: 'GUISADO', total_value: 3000, loss_quantity: 40 },
    ]),
  ]),
]

test('buildStoreBenchmark: ranqueia por % perda, calcula rede e desvio em p.p.', () => {
  const { stores, network } = buildStoreBenchmark(ROWS)
  assert.equal(stores[0].store_code, '307') // maior % perda primeiro
  assert.equal(stores[0].rank, 1)
  assert.ok(Math.abs(stores[0].loss_percent - 2.0) < 1e-9)
  // rede = 13.000 / 1.100.000 = 1,1818...%
  assert.ok(Math.abs(network.loss_percent - (13000 / 1100000) * 100) < 1e-9)
  assert.ok(Math.abs(stores[0].vs_network_pp - (2.0 - (13000 / 1100000) * 100)) < 1e-9)
  // 212 fica abaixo da rede -> desvio negativo
  const l212 = stores.find((s) => s.store_code === '212')
  assert.ok(l212.vs_network_pp < 0)
})

test('buildStoreSectorMatrix: % perda por setor x loja, só setores com dado', () => {
  const { sectors, stores } = buildStoreSectorMatrix(ROWS)
  assert.deepEqual(stores.map((s) => s.store_code), ['307', '212'])
  const acougue = sectors.find((s) => s.name === 'ACOUGUE')
  assert.ok(acougue, 'ACOUGUE presente')
  assert.equal(acougue.target, 1)
  // 307: 8000/100000 = 8%
  assert.ok(Math.abs(acougue.perStore['307'].percent - 8) < 1e-9)
  // 212: 3000/200000 = 1,5%
  assert.ok(Math.abs(acougue.perStore['212'].percent - 1.5) < 1e-9)
  // setor sem perda em nenhuma loja não aparece
  assert.ok(!sectors.some((s) => s.name === 'PADARIA'))
})

test('buildLossAlerts: pico YoY, desvio de benchmark e estouro de meta', () => {
  const alerts = buildLossAlerts(ROWS)
  const yoy = alerts.find((a) => a.type === 'yoy' && a.store_code === '307')
  assert.ok(yoy, 'alerta de pico YoY para 307')
  assert.ok(yoy.variation >= 30)
  const bench = alerts.find((a) => a.type === 'benchmark' && a.store_code === '307')
  assert.ok(bench, 'alerta de benchmark para 307 acima da rede')
  const meta = alerts.find((a) => a.type === 'meta' && a.sector === 'ACOUGUE')
  assert.ok(meta, 'alerta de meta para ACOUGUE')
  assert.ok(meta.percent > meta.target)
  // 212 não dispara pico (variação pequena)
  assert.ok(!alerts.some((a) => a.type === 'yoy' && a.store_code === '212'))
})
