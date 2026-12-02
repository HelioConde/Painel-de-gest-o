import { supabase, supabaseConfigured } from '../lib/supabase'

// Consultor de vendas ao vivo: lê os agregados sincronizados do Oracle.
const DAILY_STORE = 'superus_sales_daily_store'
const DAILY_SECTOR = 'superus_sales_daily_sector'
const MONTHLY_PRODUCT = 'superus_sales_monthly_product'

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
