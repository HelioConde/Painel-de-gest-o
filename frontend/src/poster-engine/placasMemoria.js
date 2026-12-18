import memoriaDados from '../data/placas-memoria.json' with { type: 'json' }

// Preço (ou faixa) no fim da linha. Aceita vírgula, ponto decimal, milhar e "R$",
// alinhado com o extrator de preço do parser, para a chave não falhar por formato.
const UM_PRECO = '(?:\\d{1,3}(?:\\.\\d{3})*,\\d{2}|\\d+(?:[.,]\\d{2}))'
const PRECO_FINAL = new RegExp(`\\s*(?:R\\$\\s*)?${UM_PRECO}(?:\\s+a\\s+${UM_PRECO})?\\s*$`, 'i')

// Normalização de chave: maiúsc. pt-BR, sem acento, espaços colapsados.
export function normalizarChave(value) {
  return String(value || '').toLocaleUpperCase('pt-BR').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

// Chave do produto = linha normalizada sem o preço.
export function chaveProduto(line) {
  return normalizarChave(String(line || '').replace(PRECO_FINAL, ''))
}

// Layout salvo (description/subdescription/complement/unit) do produto, ou null.
export function aplicarMemoria(line) {
  return memoriaDados[chaveProduto(line)] || null
}

// true se a chave não está na memória OU o layout difere do salvo (comparação
// normalizada, ignorando acento/caixa). Usado para enfileirar memória nova p/ PR.
export function memoriaDivergente(chave, layout) {
  const salvo = memoriaDados[chave]
  if (!salvo) return true
  return ['description', 'subdescription', 'complement', 'unit']
    .some((campo) => normalizarChave(salvo[campo]) !== normalizarChave(layout?.[campo]))
}
