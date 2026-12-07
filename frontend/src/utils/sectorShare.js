// Participação de cada setor no total do período (valor atual ÷ soma dos atuais).
// Setor com valor ≤ 0 ou inválido fica fora do total e sem barra (não há "participação negativa").
export function sectorShares(sectors = [], field = 'current_value') {
  const value = (s) => {
    const n = Number(s?.[field])
    return Number.isFinite(n) && n > 0 ? n : 0
  }
  const total = sectors.reduce((sum, s) => sum + value(s), 0)
  const shares = new Map()
  if (total <= 0) return shares
  for (const s of sectors) {
    if (value(s) > 0) shares.set(s.key || s.name, (value(s) / total) * 100)
  }
  return shares
}

const ONE_DECIMAL = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
export const shareLabel = (value) => `${ONE_DECIMAL.format(value)}%`
