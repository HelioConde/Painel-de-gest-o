// Central de Prevenção de Perdas: liga cada alerta de perda (utils/lossAnalytics)
// a um plano de ação (tabela store_action_plans) sem mudar o banco.
// Vínculo = loja + setor (alerta de loja → plano sem setor), departamento PERDAS,
// criado a partir do início da competência do alerta e não cancelado.
// shortcut: o plano não guarda o id do alerta; se um dia precisar distinguir
// "pico YoY" de "acima da rede" na mesma loja, criar coluna alert_key no banco.
import { planoAcaoHref } from './planoAcaoLink.js'

const ACTIVE = ['PENDENTE', 'EM_ANDAMENTO']

const store = (code) => String(code ?? '').trim().padStart(3, '0')
const sector = (name) => String(name ?? '').trim().toUpperCase()

export const occurrenceKey = (item) => `${store(item.store_code)}|${sector(item.sector)}`

// Estado de acompanhamento exibido na ocorrência
export function followUpStatus(plan, today) {
  if (!plan) return 'SEM_PLANO'
  if (ACTIVE.includes(plan.status) && plan.due_date && plan.due_date < today) return 'VENCIDO'
  return plan.status
}

export function linkPlansToAlerts(alerts = [], plans = [], { since = '', today = '' } = {}) {
  const byKey = new Map()
  for (const plan of plans) {
    if (plan.department !== 'PERDAS' || plan.status === 'CANCELADO') continue
    if (since && String(plan.created_at || '').slice(0, 10) < since) continue
    const key = occurrenceKey(plan)
    const current = byKey.get(key)
    if (!current || String(plan.created_at) > String(current.created_at)) byKey.set(key, plan)
  }
  return alerts.map((alert) => {
    const plan = byKey.get(occurrenceKey(alert)) || null
    return { ...alert, plan, followUp: followUpStatus(plan, today) }
  })
}

export function followUpSummary(items = []) {
  const count = { SEM_PLANO: 0, PENDENTE: 0, EM_ANDAMENTO: 0, VENCIDO: 0, CONCLUIDO: 0 }
  for (const item of items) count[item.followUp] = (count[item.followUp] || 0) + 1
  const covered = items.length - count.SEM_PLANO
  return { ...count, total: items.length, covered, coverage: items.length ? covered / items.length : null }
}

const TYPE_TITLE = {
  yoy: 'Pico de perda vs ano anterior',
  benchmark: 'Perda acima da média da rede',
  meta: 'Setor acima da meta de perda',
}

export function occurrencePlanHref(alert, competencia = '') {
  const where = alert.sector ? `${alert.sector} · Loja ${store(alert.store_code)}` : `Loja ${store(alert.store_code)}`
  return planoAcaoHref({
    department: 'PERDAS',
    store_code: store(alert.store_code),
    sector: alert.sector || '',
    title: `${TYPE_TITLE[alert.type] || 'Alerta de perda'}: ${where}`,
    description: [alert.message, competencia && `Competência ${competencia}.`].filter(Boolean).join('. '),
    // centavos: a soma das perdas chega com ruído de ponto flutuante (14533.019999…)
    baseline_value: Number.isFinite(Number(alert.loss_value)) ? Math.round(Number(alert.loss_value) * 100) / 100 : null,
  })
}
