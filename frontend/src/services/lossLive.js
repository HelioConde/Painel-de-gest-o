// Perdas ao vivo (datas livres): chama o endpoint no PC (via Tailscale Funnel)
// e devolve o MESMO shape de getLatestLossRun, para a tela reaproveitar tudo.
import { buildLossRunResult } from '../utils/lossRun'

const BASE = (import.meta.env.VITE_PERDAS_LIVE_BASE || '').replace(/\/+$/, '')
const TOKEN = import.meta.env.VITE_PERDAS_LIVE_TOKEN || ''

// Só habilita o recurso quando a URL do Funnel e o token estão configurados.
export const lossLiveConfigured = Boolean(BASE && TOKEN)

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
  const resp = await fetch(`${BASE}/api/perdas/live`, {
    method: 'POST',
    signal,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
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
