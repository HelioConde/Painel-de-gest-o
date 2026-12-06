// Perdas ao vivo (datas livres): chama o endpoint no PC (via Tailscale Funnel)
// e devolve o MESMO shape de getLatestLossRun, para a tela reaproveitar tudo.
import { buildLossRunResult } from '../utils/lossRun'
import { supabase } from '../lib/supabase'

const BASE = (import.meta.env.VITE_PERDAS_LIVE_BASE || '').replace(/\/+$/, '')

// Só precisa da URL do Funnel: a autorização reusa o login do painel (JWT do
// Supabase da sessão atual), nada secreto embutido no site.
export const lossLiveConfigured = Boolean(BASE)

async function sessionToken() {
  if (!supabase) return ''
  const { data } = await supabase.auth.getSession()
  return data?.session?.access_token || ''
}

export function mapLiveResponse(json) {
  const period = {
    current_start: json.current_period.start,
    current_end: json.current_period.end,
    previous_start: json.previous_period.start,
    previous_end: json.previous_period.end,
  }
  return buildLossRunResult(json.rows || [], period, {
    requestedPeriod: `live:${period.current_start}..${period.current_end}`,
  })
}

export async function fetchLiveLossRun({ start, end, stores, signal } = {}) {
  if (!lossLiveConfigured) throw new Error('PERDAS_LIVE_NOT_CONFIGURED')
  const token = await sessionToken()
  if (!token) throw new Error('Faça login no painel para calcular as perdas ao vivo.')
  const resp = await fetch(`${BASE}/api/perdas/live`, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ start, end, ...(stores && stores.length ? { stores } : {}) }),
  })
  if (!resp.ok) {
    let detail = `HTTP ${resp.status}`
    try {
      const body = await resp.json()
      detail = body.message || body.error || detail
    } catch {
      /* corpo não-JSON: mantém o status */
    }
    throw new Error(detail)
  }
  return mapLiveResponse(await resp.json())
}
