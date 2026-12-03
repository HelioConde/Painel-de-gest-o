// Lógica pura da tela "Efetividade de tabloide": a participação por loja já
// vem calculada da view superus_tabloid_efetividade; aqui montamos a rede
// (soma das lojas) e protegemos a divisão por zero. Nada de margem.

function participacao(tab, total) {
  const t = Number(total) || 0
  if (t <= 0) return null
  return (Number(tab) || 0) / t
}

// rows: [{ store_code, venda_tab, venda_total, produtos }]
export function rollupEfetividade(rows) {
  const lojas = (rows ?? [])
    .map((r) => ({
      store_code: r.store_code,
      vendaTab: Number(r.venda_tab) || 0,
      vendaTotal: Number(r.venda_total) || 0,
      produtos: Number(r.produtos) || 0,
      participacao: participacao(r.venda_tab, r.venda_total),
    }))
    .sort((a, b) => b.vendaTab - a.vendaTab || String(a.store_code).localeCompare(String(b.store_code)))

  const vendaTab = lojas.reduce((s, l) => s + l.vendaTab, 0)
  const vendaTotal = lojas.reduce((s, l) => s + l.vendaTotal, 0)

  return {
    rede: { vendaTab, vendaTotal, participacao: participacao(vendaTab, vendaTotal) },
    lojas,
  }
}
