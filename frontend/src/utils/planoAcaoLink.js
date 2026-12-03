// Monta o link para "Planos de ação" já pré-preenchido. Os nomes e limites dos
// parâmetros seguem exatamente o que ActionPlansPage.prefillFromRadar lê, para
// transformar um insight (setor em queda, produto sem giro, etc.) numa ação.
const LIMITS = { sector: 80, title: 180, description: 2000 }

function numeric(value) {
  if (value === null || value === undefined || value === '') return null
  const n = Number(value)
  return Number.isFinite(n) && n >= 0 ? String(n).slice(0, 30) : null
}

export function planoAcaoHref(params = {}) {
  const sp = new URLSearchParams()
  const put = (key, value, max) => {
    if (value === null || value === undefined) return
    const s = String(value).trim()
    if (!s) return
    sp.set(key, max ? s.slice(0, max) : s)
  }
  put('department', params.department)
  put('store_code', params.store_code)
  put('sector', params.sector, LIMITS.sector)
  put('title', params.title, LIMITS.title)
  put('description', params.description, LIMITS.description)
  const base = numeric(params.baseline_value)
  if (base !== null) sp.set('baseline_value', base)
  const target = numeric(params.target_value)
  if (target !== null) sp.set('target_value', target)

  const qs = sp.toString()
  return qs ? `/planos-acao?${qs}` : '/planos-acao'
}
