import { supabase, supabaseConfigured } from '../lib/supabase'

// Consultor de vendas ao vivo: lê os agregados sincronizados do Oracle.
const DAILY_STORE = 'superus_sales_daily_store'
const DAILY_SECTOR = 'superus_sales_daily_sector'
const MONTHLY_PRODUCT = 'superus_sales_monthly_product'
// Matview (refresh pela sync mensal): consulta ~2ms em vez de ~10,4s da view,
// que estourava o statement_timeout. Mesma agregação da superus_sales_monthly_sector.
const MONTHLY_SECTOR = 'superus_sales_monthly_sector_mv'

function ensureConfigured() {
  if (!supabaseConfigured) throw new Error('SUPABASE_NOT_CONFIGURED')
}

function applyStores(query, stores) {
  return stores && stores.length ? query.in('store_code', stores) : query
}

export async function getDailyStore({ stores, start, end }) {
  ensureConfigured()
  const query = applyStores(
    supabase
      .from(DAILY_STORE)
      .select('store_code,sales_date,gross_sales,net_cost,gross_profit,item_quantity,coupon_count')
      .gte('sales_date', start)
      .lte('sales_date', end)
      .order('sales_date', { ascending: true }),
    stores,
  )
  const { data, error } = await query
  if (error) throw error
  return data ?? []
}

export async function getDailySector({ stores, start, end }) {
  ensureConfigured()
  const query = applyStores(
    supabase
      .from(DAILY_SECTOR)
      .select('store_code,sales_date,sector_code,sector_name,gross_sales,gross_profit,item_quantity')
      .gte('sales_date', start)
      .lte('sales_date', end),
    stores,
  )
  const { data, error } = await query
  if (error) throw error
  return data ?? []
}

export async function getMonthlyProduct({ stores, monthStart, monthEnd }) {
  ensureConfigured()
  const query = applyStores(
    supabase
      .from(MONTHLY_PRODUCT)
      .select('store_code,month_start,product_code,product_name,sector_name,quantity,gross_sales,gross_profit,promo_quantity,promo_sales')
      .gte('month_start', monthStart)
      .lte('month_start', monthEnd)
      .order('gross_sales', { ascending: false })
      .limit(3000),
    stores,
  )
  const { data, error } = await query
  if (error) throw error
  return data ?? []
}

// Venda por setor (mensal): lê a view agregada superus_sales_monthly_sector.
// months = [mesAtual, mesmoMesAnoAnterior] como 'YYYY-MM-01'.
export async function getMonthlySector({ stores, months }) {
  ensureConfigured()
  const query = applyStores(
    supabase
      .from(MONTHLY_SECTOR)
      .select('store_code,month_start,sector_code,sector_name,gross_sales')
      .in('month_start', months ?? []),
    stores,
  )
  const { data, error } = await query
  if (error) throw error
  return data ?? []
}

// Curva ABC / Sem giro: leem as views agregadas no servidor.
const PRODUCT_ABC = 'superus_product_abc'
const PRODUCT_ABC_RESUMO = 'superus_product_abc_resumo'
// Materialized view (refresh por pg_cron): consulta ~3ms em vez de ~1,6s da view.
const SEM_GIRO = 'superus_sem_giro_mv'

export async function getProductAbcResumo({ store, month }) {
  ensureConfigured()
  const { data, error } = await supabase
    .from(PRODUCT_ABC_RESUMO)
    .select('classe,produtos,venda,pct_venda')
    .eq('store_code', store)
    .eq('month_start', month)
  if (error) throw error
  return data ?? []
}

export async function getProductAbcTop({ store, month, limit = 50 }) {
  ensureConfigured()
  const { data, error } = await supabase
    .from(PRODUCT_ABC)
    .select('product_code,product_name,sector_name,quantity,gross_sales,pct_acum,classe')
    .eq('store_code', store)
    .eq('month_start', month)
    .order('gross_sales', { ascending: false })
    .limit(limit)
  if (error) throw error
  return data ?? []
}

export async function getSemGiro({ store, month, limit = 100 }) {
  ensureConfigured()
  const { data, error } = await supabase
    .from(SEM_GIRO)
    .select('product_code,product_name,sector_name,venda_3m,venda_media_mes')
    .eq('store_code', store)
    .eq('month_start', month)
    .order('venda_media_mes', { ascending: false })
    .limit(limit)
  if (error) throw error
  return data ?? []
}

// Menor e maior mês disponível em monthly_product (para o seletor de mês).
export async function getMonthlyProductRange() {
  ensureConfigured()
  const [{ data: maxRow, error: maxError }, { data: minRow, error: minError }] = await Promise.all([
    supabase.from(MONTHLY_PRODUCT).select('month_start').order('month_start', { ascending: false }).limit(1).maybeSingle(),
    supabase.from(MONTHLY_PRODUCT).select('month_start').order('month_start', { ascending: true }).limit(1).maybeSingle(),
  ])
  if (maxError) throw maxError
  if (minError) throw minError
  return { min: minRow?.month_start ?? null, max: maxRow?.month_start ?? null }
}

// Menor e maior mês disponível na view de setor (para o seletor de mês).
export async function getMonthlySectorRange() {
  ensureConfigured()
  const [{ data: maxRow, error: maxError }, { data: minRow, error: minError }] = await Promise.all([
    supabase.from(MONTHLY_SECTOR).select('month_start').order('month_start', { ascending: false }).limit(1).maybeSingle(),
    supabase.from(MONTHLY_SECTOR).select('month_start').order('month_start', { ascending: true }).limit(1).maybeSingle(),
  ])
  if (maxError) throw maxError
  if (minError) throw minError
  return { min: minRow?.month_start ?? null, max: maxRow?.month_start ?? null }
}

// Menor e maior data disponível para montar o intervalo padrão/limites.
export async function getAvailableDailyRange() {
  ensureConfigured()
  const [{ data: maxRow, error: maxError }, { data: minRow, error: minError }] = await Promise.all([
    supabase.from(DAILY_STORE).select('sales_date').order('sales_date', { ascending: false }).limit(1).maybeSingle(),
    supabase.from(DAILY_STORE).select('sales_date').order('sales_date', { ascending: true }).limit(1).maybeSingle(),
  ])
  if (maxError) throw maxError
  if (minError) throw minError
  return { min: minRow?.sales_date ?? null, max: maxRow?.sales_date ?? null }
}
