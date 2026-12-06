import { supabase, supabaseConfigured } from '../lib/supabase'
import { buildLossRunResult, lossPeriodKey, parsePeriodKey } from '../utils/lossRun'

export { lossPeriodKey }

const TABLE = 'loss_period_snapshots'
const COLUMNS = [
  'store_code',
  'store_name',
  'current_start',
  'current_end',
  'previous_start',
  'previous_end',
  'current_record_count',
  'previous_record_count',
  'current_loss_quantity',
  'previous_loss_quantity',
  'current_total_value',
  'previous_total_value',
  'current_sales_value',
  'previous_sales_value',
  'current_loss_sales_percent',
  'previous_loss_sales_percent',
  'loss_difference',
  'loss_variation_percent',
  'sales_difference',
  'sales_variation_percent',
  'run_id',
  'details',
  'quality',
  'updated_at',
].join(',')

function ensureConfigured() {
  if (!supabaseConfigured) throw new Error('SUPABASE_NOT_CONFIGURED')
}

// A mesma competência pode reunir coletas executadas em momentos diferentes.
// Não filtramos por run_id: cada loja possui sua própria linha e pode ter sido
// reprocessada isoladamente. A integridade é exposta, nunca disfarçada.
const PERIOD_FIELDS = 'current_start,current_end,previous_start,previous_end,updated_at'

export async function getAvailableLossPeriods() {
  ensureConfigured()
  // Metadados apenas: não transporta o JSONB pesado ao abrir o seletor.
  const { data, error } = await supabase
    .from(TABLE)
    .select(PERIOD_FIELDS)
    .order('current_end', { ascending: false })
    .order('updated_at', { ascending: false })
    .limit(600)
  if (error) throw error
  const unique = new Map()
  for (const row of data || []) {
    const key = lossPeriodKey(row)
    if (!unique.has(key)) unique.set(key, { ...row, key })
  }
  return [...unique.values()]
}

export async function getLatestLossRun(periodKey = null) {
  ensureConfigured()
  let period
  if (periodKey) {
    period = parsePeriodKey(periodKey)
  } else {
    const { data: latest, error: latestError } = await supabase
      .from(TABLE)
      .select(PERIOD_FIELDS)
      .order('current_end', { ascending: false })
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (latestError) throw latestError
    if (!latest) return null
    period = latest
  }

  const { data, error } = await supabase
    .from(TABLE)
    .select(COLUMNS)
    .eq('current_start', period.current_start)
    .eq('current_end', period.current_end)
    .eq('previous_start', period.previous_start)
    .eq('previous_end', period.previous_end)
    .limit(20)

  if (error) throw error
  if (!data?.length) return null

  return buildLossRunResult(data, period, { requestedPeriod: periodKey || 'latest' })
}
