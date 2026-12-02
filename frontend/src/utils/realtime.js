// Leitura do snapshot de Venda em Tempo Real (snapshot_type REALTIME).
// Helper puro (testável com node --test), sem React.
import { getDetails } from './snapshot.js'

const STORE_ORDER = ['307', '212', '600', '120', '033', '018']

// % do que já se vendeu hoje em relação ao dia inteiro do ano passado.
export function attainedPercent(current, previous) {
  const cur = Number(current || 0)
  const prev = Number(previous || 0)
  if (!(prev > 0)) return null
  return Math.round((cur / prev) * 1000) / 10
}

export function getRealtimeNetwork(snapshot) {
  const network = getDetails(snapshot)?.network
  if (!network) return null
  return {
    ...network,
    attained_percent: attainedPercent(network.current_value, network.previous_value),
  }
}

export function getRealtimeStoreRows(snapshot) {
  const stores = getDetails(snapshot)?.stores
  if (!Array.isArray(stores)) return []
  return stores
    .map((store) => {
      const code = String(store.store_code || '').padStart(3, '0')
      return {
        store_code: code,
        store_name: store.store_name || '',
        current_value: store.current_value,
        previous_value: store.previous_value,
        difference_value: store.difference_value,
        variation_percent: store.variation_percent,
        attained_percent: attainedPercent(store.current_value, store.previous_value),
        sectors: Array.isArray(store.sectors) ? store.sectors : [],
      }
    })
    .sort((a, b) => {
      const ai = STORE_ORDER.indexOf(a.store_code)
      const bi = STORE_ORDER.indexOf(b.store_code)
      return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi)
    })
}

export function getRealtimeUpdatedAt(snapshot) {
  return snapshot?.updated_at ?? null
}
