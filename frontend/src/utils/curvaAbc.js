// Lógica pura da tela "Curva ABC / Sem giro".
// A classificação ABC e a lista de sem giro são calculadas nas views do
// Supabase (superus_product_abc_resumo, superus_sem_giro). Aqui só montamos
// os objetos de exibição a partir das linhas já agregadas. Margem é vetada:
// nada de gross_profit nestas telas.

const CLASSES = ['A', 'B', 'C']

function zero() {
  return { produtos: 0, venda: 0, pct: 0 }
}

// rows: [{ classe, produtos, venda, pct_venda }] (uma por classe, pode faltar)
export function montarResumoAbc(rows) {
  const porClasse = { A: zero(), B: zero(), C: zero() }
  for (const row of rows ?? []) {
    const c = row?.classe
    if (!CLASSES.includes(c)) continue
    porClasse[c] = {
      produtos: Number(row.produtos) || 0,
      venda: Number(row.venda) || 0,
      pct: Number(row.pct_venda) || 0,
    }
  }
  const totalProdutos = CLASSES.reduce((s, c) => s + porClasse[c].produtos, 0)
  const totalVenda = CLASSES.reduce((s, c) => s + porClasse[c].venda, 0)
  return { ...porClasse, totalProdutos, totalVenda }
}

// rows: [{ venda_media_mes, ... }]
export function totalSemGiro(rows) {
  const lista = rows ?? []
  const vendaMesParado = lista.reduce((s, r) => s + (Number(r?.venda_media_mes) || 0), 0)
  return { produtos: lista.length, vendaMesParado }
}
