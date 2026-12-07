// Linha do tempo de atividades (fase 1, sem banco novo): une as execuções de
// sincronização (sync_runs) e os planos de ação (store_action_plans) em eventos
// ordenados do mais recente para o mais antigo, agrupados por dia.
// shortcut: plano só tem created_at/updated_at (não há histórico de quem mudou o
// quê); "atualizado" mostra o status atual. Auditoria real exige tabela de eventos.

import { isoDate } from './formatters.js'

const STATUS_LABEL = {
  PENDENTE: 'Pendente',
  EM_ANDAMENTO: 'Em andamento',
  CONCLUIDO: 'Concluído',
  CANCELADO: 'Cancelado',
}

const toDate = (value) => {
  if (!value) return null
  const d = new Date(String(value).includes('T') ? value : String(value).replace(' ', 'T'))
  return Number.isNaN(d.getTime()) ? null : d
}

const minutesBetween = (a, b) => Math.round((b - a) / 60000)

// Execuções normais levam 2–10 min; RUNNING além disso ficou sem conclusão gravada.
const STALE_RUN_MS = 60 * 60000

function syncEvent(run, now) {
  const at = toDate(run.started_at)
  if (!at) return null
  const end = toDate(run.finished_at)
  const status = String(run.status || '').toUpperCase()
  const failed = status === 'FAILED'
  const running = status === 'RUNNING' && !end
  const stale = running && now - at > STALE_RUN_MS
  const duration = end ? minutesBetween(at, end) : null
  const label = failed ? 'Falha na importação'
    : stale ? 'Importação sem conclusão registrada'
      : running ? 'Importação em andamento'
        : 'Importação concluída'
  return {
    id: `sync-${run.id}`,
    at,
    kind: 'sync',
    tone: failed || stale ? 'alert' : running ? 'neutral' : 'ok',
    title: `${label}${run.sync_type ? ` · ${run.sync_type}` : ''}`,
    detail: [
      run.period_start && run.period_end ? `Período ${isoDate(run.period_start)} a ${isoDate(run.period_end)}` : null,
      duration !== null ? `${duration < 1 ? 'menos de 1' : duration} min` : null,
      stale ? 'conferir o worker: começou e não gravou término' : null,
      failed && run.message ? run.message : null,
    ].filter(Boolean).join(' · '),
  }
}

function planEvents(plan) {
  const created = toDate(plan.created_at)
  if (!created) return []
  const where = [plan.store_code && `Loja ${plan.store_code}`, plan.sector].filter(Boolean).join(' · ')
  const events = [{
    id: `plan-${plan.id}-created`,
    at: created,
    kind: 'plan-created',
    tone: 'neutral',
    title: `Plano criado: ${plan.title}`,
    detail: [where, plan.department, plan.owner_name && `Responsável ${plan.owner_name}`].filter(Boolean).join(' · '),
  }]
  const updated = toDate(plan.updated_at)
  // updated_at é preenchido na criação também; só conta mudança real (> 1 min depois)
  if (updated && updated - created > 60000) {
    events.push({
      id: `plan-${plan.id}-updated`,
      at: updated,
      kind: 'plan-updated',
      tone: plan.status === 'CONCLUIDO' ? 'done' : plan.status === 'CANCELADO' ? 'muted' : 'neutral',
      title: `Plano ${plan.status === 'CONCLUIDO' ? 'concluído' : 'atualizado'}: ${plan.title}`,
      detail: [where, `Situação atual: ${STATUS_LABEL[plan.status] || plan.status}`].filter(Boolean).join(' · '),
    })
  }
  return events
}

export function buildActivityTimeline({ syncs = [], plans = [] } = {}, { limit = 40, now = new Date() } = {}) {
  return [...syncs.map((run) => syncEvent(run, now)), ...plans.flatMap(planEvents)]
    .filter(Boolean)
    .sort((a, b) => b.at - a.at)
    .slice(0, limit)
}

const dayKey = (d) => d.toLocaleDateString('en-CA')

export function groupByDay(events = [], now = new Date()) {
  const today = dayKey(now)
  const yesterday = dayKey(new Date(now.getTime() - 86400000))
  const groups = []
  for (const event of events) {
    const key = dayKey(event.at)
    let group = groups[groups.length - 1]
    if (!group || group.key !== key) {
      const label = key === today ? 'Hoje' : key === yesterday ? 'Ontem'
        : event.at.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })
      group = { key, label, events: [] }
      groups.push(group)
    }
    group.events.push(event)
  }
  return groups
}
