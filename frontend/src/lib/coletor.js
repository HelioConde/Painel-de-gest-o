// Acesso ao servidor do coletor (Oracle vivo) pela internet, via Tailscale Funnel.
// A Cartazes (Pages) não fala direto com o Oracle: pede ao coletor, que roda no PC
// da loja. Só funciona com esse PC ligado. O coletor libera a origem do Painel no
// CORS (ver PAINEL_ORIGIN no .env do coletor).
const COLETOR_BASE = (import.meta.env.VITE_COLETOR_BASE || 'https://usuario-pc.taila17108.ts.net').replace(/\/+$/, '')

export const coletorConfigurado = Boolean(COLETOR_BASE)

async function pegarJson(caminho, { signal } = {}) {
  const resp = await fetch(`${COLETOR_BASE}${caminho}`, { signal, headers: { Accept: 'application/json' } })
  if (!resp.ok) throw new Error(`coletor ${resp.status}`)
  return resp.json()
}

// Busca de produto para o autocomplete. `q` só números → EAN/código; texto → nome.
export async function buscarProdutos(q, loja, { signal } = {}) {
  const termo = String(q || '').trim()
  if (!termo) return []
  const params = new URLSearchParams({ q: termo })
  if (loja != null && String(loja) !== '') params.set('loja', String(loja))
  const dados = await pegarJson(`/api/buscar?${params.toString()}`, { signal })
  return Array.isArray(dados?.produtos) ? dados.produtos : []
}

export async function listarLojas({ signal } = {}) {
  const dados = await pegarJson('/api/lojas', { signal })
  return Array.isArray(dados?.lojas) ? dados.lojas : []
}
