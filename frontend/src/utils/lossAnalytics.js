// Análises de Perda (Grupo A) derivadas client-side de loss_period_snapshots.
// São poucas linhas por período (6 lojas), então agregamos no cliente a partir do
// mesmo payload que a tela de Perdas já carrega — sem novas views no banco.
import { LOSS_SECTOR_ORDER, LOSS_SECTOR_TARGETS } from '../config/lossTargets.js'
import { buildSectorSummary } from './lossDashboard.js'
import { rowLossVariation } from './losses.js'

function num(value) {
  const numeric = Number(value)
  return Number.isFinite(numeric) ? numeric : 0
}

function pct(part, whole) {
  const denominator = num(whole)
  if (!denominator) return null
  return (num(part) / denominator) * 100
}

// Limiares de alerta num único ponto, ajustáveis sem tocar na lógica.
export const LOSS_ALERT_THRESHOLDS = {
  yoySpikePercent: 30, // perda cresceu >=30% vs ano anterior
  benchmarkGapPP: 0.5, // loja >=0,5 p.p. acima da % perda da rede
  minStoreLoss: 500, // ignora ruído de lojas com perda irrelevante
}

// 1. Benchmark entre lojas: ranqueia por % perda e mede o desvio vs a rede.
export function buildStoreBenchmark(rows = []) {
  const stores = rows.map((row) => ({
    store_code: String(row.store_code),
    store_name: row.store_name,
    loss_value: num(row.current_total_value),
    sales_value: num(row.current_sales_value),
    loss_percent:
      row.current_loss_sales_percent ?? pct(row.current_total_value, row.current_sales_value),
    previous_loss_percent:
      row.previous_loss_sales_percent ?? pct(row.previous_total_value, row.previous_sales_value),
    loss_variation_percent: rowLossVariation(row),
  }))

  const lossTotal = stores.reduce((sum, item) => sum + item.loss_value, 0)
  const salesTotal = stores.reduce((sum, item) => sum + item.sales_value, 0)
  const networkPercent = pct(lossTotal, salesTotal)

  const ranked = [...stores]
    .sort((a, b) => (b.loss_percent ?? -1) - (a.loss_percent ?? -1))
    .map((item, index) => ({
      ...item,
      rank: index + 1,
      vs_network_pp:
        item.loss_percent == null || networkPercent == null
          ? null
          : item.loss_percent - networkPercent,
    }))

  return {
    stores: ranked,
    network: { loss_value: lossTotal, sales_value: salesTotal, loss_percent: networkPercent },
  }
}

// 2. Matriz % perda por setor x loja (só setores com perda em alguma loja).
export function buildStoreSectorMatrix(rows = []) {
  const stores = rows.map((row) => ({
    store_code: String(row.store_code),
    store_name: row.store_name,
  }))

  const perStoreSectors = new Map() // store_code -> Map(sectorName -> cell)
  const netLoss = new Map()
  const netSales = new Map()

  for (const row of rows) {
    const summary = buildSectorSummary(row)
    const sectorMap = new Map()
    for (const sec of summary.sectors) {
      sectorMap.set(sec.name, {
        percent: sec.current.percent,
        loss: num(sec.current.loss),
        sales: sec.current.sales,
      })
      netLoss.set(sec.name, num(netLoss.get(sec.name)) + num(sec.current.loss))
      if (sec.current.sales != null) {
        netSales.set(sec.name, num(netSales.get(sec.name)) + num(sec.current.sales))
      }
    }
    perStoreSectors.set(String(row.store_code), sectorMap)
  }

  const sectors = LOSS_SECTOR_ORDER.map((name) => {
    const perStore = {}
    let hasData = false
    for (const store of stores) {
      const cell = perStoreSectors.get(store.store_code)?.get(name) || {
        percent: null,
        loss: 0,
        sales: null,
      }
      perStore[store.store_code] = cell
      if (num(cell.loss) > 0) hasData = true
    }
    const networkLoss = num(netLoss.get(name))
    const networkSales = netSales.has(name) ? num(netSales.get(name)) : null
    return {
      name,
      target: LOSS_SECTOR_TARGETS[name] ?? null,
      perStore,
      network: { loss: networkLoss, sales: networkSales, percent: pct(networkLoss, networkSales) },
      hasData,
    }
  }).filter((sector) => sector.hasData)

  return { stores, sectors }
}

// Nota: a Curva ABC de perdas já existe em LossParetoPage (utils/operationalInsights.lossPareto).
// Aqui cuidamos só do que falta no projeto: os alertas de pico (abaixo).

// Alertas de pico: cruza pico YoY, desvio de benchmark e estouro de meta por setor.
export function buildLossAlerts(rows = [], { thresholds = LOSS_ALERT_THRESHOLDS } = {}) {
  const alerts = []
  const benchmark = buildStoreBenchmark(rows)
  const networkPercent = benchmark.network.loss_percent

  for (const store of benchmark.stores) {
    if (
      store.loss_value >= thresholds.minStoreLoss &&
      store.loss_variation_percent != null &&
      store.loss_variation_percent >= thresholds.yoySpikePercent
    ) {
      alerts.push({
        type: 'yoy',
        severity: 'alta',
        store_code: store.store_code,
        store_name: store.store_name,
        loss_value: store.loss_value,
        loss_percent: store.loss_percent,
        variation: store.loss_variation_percent,
        message: `Perda ${store.store_name} subiu ${store.loss_variation_percent.toFixed(0)}% vs ano anterior`,
      })
    }
    if (
      networkPercent != null &&
      store.loss_percent != null &&
      store.loss_value >= thresholds.minStoreLoss &&
      store.loss_percent - networkPercent >= thresholds.benchmarkGapPP
    ) {
      alerts.push({
        type: 'benchmark',
        severity: 'media',
        store_code: store.store_code,
        store_name: store.store_name,
        loss_value: store.loss_value,
        loss_percent: store.loss_percent,
        gap_pp: store.loss_percent - networkPercent,
        message: `${store.store_name} está ${(store.loss_percent - networkPercent).toFixed(2)} p.p. acima da rede`,
      })
    }
  }

  const matrix = buildStoreSectorMatrix(rows)
  for (const sector of matrix.sectors) {
    if (sector.target == null) continue
    for (const store of matrix.stores) {
      const cell = sector.perStore[store.store_code]
      if (cell && cell.percent != null && num(cell.loss) > 0 && cell.percent > sector.target) {
        alerts.push({
          type: 'meta',
          severity: 'media',
          store_code: store.store_code,
          store_name: store.store_name,
          sector: sector.name,
          percent: cell.percent,
          target: sector.target,
          loss_value: num(cell.loss),
          message: `${sector.name} em ${store.store_name}: ${cell.percent.toFixed(1)}% (meta ${sector.target}%)`,
        })
      }
    }
  }

  const sevRank = { alta: 0, media: 1, baixa: 2 }
  alerts.sort(
    (a, b) => (sevRank[a.severity] - sevRank[b.severity]) || num(b.loss_value) - num(a.loss_value),
  )
  return alerts
}
