import memoriaDados from '../data/placas-memoria.json' with { type: 'json' }

// Preço (ou faixa de preço) no fim da linha, para formar a chave do produto.
const PRECO_FINAL = /\s*(?:R\$\s*)?\d{1,3}(?:\.\d{3})*,\d{2}(?:\s+a\s+\d{1,3}(?:\.\d{3})*,\d{2})?\s*$/i

function norm(value) {
  return String(value || '').toLocaleUpperCase('pt-BR').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

// Chave do produto = linha normalizada (maiúsc., sem acento, espaços colapsados) sem o preço.
export function chaveProduto(line) {
  return norm(String(line || '').replace(PRECO_FINAL, ''))
}

// Layout salvo (description/subdescription/complement/unit) do produto, ou null.
export function aplicarMemoria(line) {
  return memoriaDados[chaveProduto(line)] || null
}
