// Montagem pura do "resultado de perdas" consumido pela tela de Perdas.
// Sem dependência de Supabase: serve tanto o snapshot sincronizado
// (services/losses.js) quanto o endpoint ao vivo (services/lossLive.js),
// garantindo o MESMO shape de retorno para a UI.
import { LOSS_STORE_ORDER } from './losses.js'
import { sanitizeLossRow } from './lossProducts.js'

function number(value) {
  return Number(value || 0)
}

export function variation(current, previous) {
  const cur = number(current)
  const prev = number(previous)
  if (!prev) return null
  return ((cur - prev) / prev) * 100
}

export function lossSalesPercent(loss, sales) {
  const salesValue = number(sales)
  if (!salesValue) return null
  return (number(loss) / salesValue) * 100
}

export function aggregateLossRows(rows) {
  const currentLoss = rows.reduce((sum, row) => sum + number(row.current_total_value), 0)
  const previousLoss = rows.reduce((sum, row) => sum + number(row.previous_total_value), 0)
  const currentSales = rows.reduce((sum, row) => sum + number(row.current_sales_value), 0)
  const previousSales = rows.reduce((sum, row) => sum + number(row.previous_sales_value), 0)

  return {
    store_count: rows.length,
    current_record_count: rows.reduce((sum, row) => sum + number(row.current_record_count), 0),
    previous_record_count: rows.reduce((sum, row) => sum + number(row.previous_record_count), 0),
    current_loss_quantity: rows.reduce((sum, row) => sum + number(row.current_loss_quantity), 0),
    previous_loss_quantity: rows.reduce((sum, row) => sum + number(row.previous_loss_quantity), 0),
    current_total_value: currentLoss,
    previous_total_value: previousLoss,
    loss_difference: currentLoss - previousLoss,
    loss_variation_percent: variation(currentLoss, previousLoss),
    current_sales_value: currentSales,
    previous_sales_value: previousSales,
    current_loss_sales_percent: lossSalesPercent(currentLoss, currentSales),
    previous_loss_sales_percent: lossSalesPercent(previousLoss, previousSales),
  }
}

export function lossPeriodKey(period) {
  return [period?.current_start, period?.current_end, period?.previous_start, period?.previous_end].join('|')
}

export function parsePeriodKey(key) {
  const parts = String(key || '').split('|')
  if (parts.length !== 4 || !parts.every((value) => /^\d{4}-\d{2}-\d{2}$/.test(value))) {
    throw new Error('Período de perdas inválido.')
  }
  const [current_start, current_end, previous_start, previous_end] = parts
  return { current_start, current_end, previous_start, previous_end }
}

function pad(code) {
  return String(code).padStart(3, '0')
}

// Monta o objeto de resultado (linhas saneadas/ordenadas, totais, lojas faltantes).
// ``period`` traz current_start/current_end/previous_start/previous_end.
export function buildLossRunResult(rawRows, period, { requestedPeriod = 'latest' } = {}) {
  const rows = (rawRows || []).map(sanitizeLossRow).sort((a, b) => {
    const ai = LOSS_STORE_ORDER.indexOf(pad(a.store_code))
    const bi = LOSS_STORE_ORDER.indexOf(pad(b.store_code))
    return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi)
  })
  const presentStores = new Set(rows.map((row) => pad(row.store_code)))
  const missingStores = LOSS_STORE_ORDER.filter((code) => !presentStores.has(code))
  const runIds = [...new Set(rows.map((row) => row.run_id).filter(Boolean))]
  const updatedAt = rows.map((row) => row.updated_at).filter(Boolean).sort().at(-1) || null

  return {
    run_id: runIds.length === 1 ? runIds[0] : null,
    run_ids: runIds,
    current_start: period.current_start,
    current_end: period.current_end,
    previous_start: period.previous_start,
    previous_end: period.previous_end,
    period_key: lossPeriodKey(period),
    requested_period: requestedPeriod,
    missing_stores: missingStores,
    complete: missingStores.length === 0 && rows.length === LOSS_STORE_ORDER.length,
    updated_at: updatedAt,
    rows,
    totals: aggregateLossRows(rows),
  }
}
