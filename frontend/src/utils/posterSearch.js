// Helpers da busca de produto das placas: formatar preço e montar a linha que
// entra no "Cole seus produtos". O servidor do coletor já resolve o preço
// (promocional se houver, senão o normal) em `precoFinal`.

export function formatPriceBR(value) {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return ''
  return n.toFixed(2).replace('.', ',')
}

// "Nome e preço": ex. "Cerveja Heineken Long Neck 330ml 5,99". Sem preço, só o nome.
export function productToLine(item) {
  const nome = String(item?.nome || '').trim()
  const preco = formatPriceBR(item?.precoFinal)
  return preco ? `${nome} ${preco}` : nome
}

// Acrescenta uma linha ao texto atual, sem deixar linha em branco no começo nem
// quebra dupla quando o texto já termina em \n.
export function appendProductLine(sourceText, line) {
  const base = String(sourceText || '').replace(/\s+$/, '')
  return base ? `${base}\n${line}` : line
}

// Promoção na frente (ordenação estável): quem está em promoção vem primeiro,
// mantendo a ordem relativa que o servidor já mandou (alfabética) dentro de
// cada grupo. Ajuda a identificar quais produtos precisam de placa.
export function ordenarPromoPrimeiro(itens) {
  return [...(itens || [])].sort((a, b) => Number(b?.precoPromocional != null) - Number(a?.precoPromocional != null))
}

// Etiquetas imprimem o código interno. Para consultas numéricas, jamais
// substituir um código inexistente pelo primeiro produto parecido ou em promoção.
export function labelSearchResults(items, term, filterProduct) {
  const query = String(term ?? '').trim()
  const eligible = (items || []).filter(item => !filterProduct || filterProduct(item))
  if (!/^\d+$/.test(query)) return ordenarPromoPrimeiro(eligible)
  return eligible.filter(item => String(item?.codigo ?? '').trim() === query)
}
