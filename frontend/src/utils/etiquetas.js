export const LABELS_PER_SHEET = 12
export const STORAGE_KEY = 'primor-etiquetas-v1'
export const DRAFT_STORAGE_KEY = 'primor-etiquetas-entrada-v1'

export const INITIAL_LABELS = [
  { id: '5403', name: 'TEMPERO ALHO/SALSA/CEBOLA', code: '5403', price: '7,99', unit: 'A CADA 100G', copies: '1' },
  { id: '3047', name: 'CHIMICHURRI C/ PIMENTA', code: '3047', price: '6,99', unit: 'A CADA 100G', copies: '1' },
  { id: '3168', name: 'TEMPERO SALSA/CEBOLA/BACON', code: '3168', price: '6,99', unit: 'A CADA 100G', copies: '1' },
]

export function labelPrice(value) {
  const raw = String(value ?? '').trim().replace(/^R\$\s*/, '')
  if (!/^\d{1,5}([,.]\d{1,2})?$/.test(raw)) return null
  return Number(raw.replace(',', '.')).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function labelError(label) {
  const copies = String(label.copies)
  if (!/^\d{1,2}$/.test(copies)) return 'Quantidade: use de 0 a 99.'
  if (Number(copies) === 0) return ''
  if (!label.name.trim() || label.name.length > 70) return 'Informe um nome de até 70 caracteres.'
  if (!/^\d{1,12}$/.test(label.code.trim())) return 'Informe um código numérico de até 12 dígitos.'
  if (labelPrice(label.price) === null) return 'Informe um preço válido (ex.: 7,99).'
  if (!label.unit.trim() || label.unit.length > 24) return 'Informe a unidade (até 24 caracteres).'
  return ''
}

export function paginateLabels(labels) {
  const items = labels.filter(label => !labelError(label)).flatMap(label =>
    Array.from({ length: Number(label.copies) }, (_, index) => ({ ...label, printId: label.id + '-' + index })))
  const pages = []
  for (let index = 0; index < items.length; index += LABELS_PER_SHEET) pages.push(items.slice(index, index + LABELS_PER_SHEET))
  return pages
}

export function readLabels(storage) {
  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (raw !== null) {
      const rows = JSON.parse(raw)
      if (Array.isArray(rows) && rows.every(row => row && ['id', 'name', 'code', 'price', 'unit', 'copies'].every(key => typeof row[key] === 'string'))) return rows
    }
  } catch { /* armazenamento indisponível */ }
  return []
}

// A API usada pelos Cartazes informa nome, código e preço final por produto.
// Quando há unidade explícita, ela prevalece; sem unidade, exige KG separado
// no fim da descrição (não confundir com pacotes de 1 kg, 5kg etc.).
export function isKgProduct(item) {
  const unit = String(item?.unidade ?? item?.unidadeVenda ?? item?.unidadeMedida ?? item?.unidade_venda ?? '').trim().toUpperCase()
  const name = String(item?.nome ?? '').trim()
  const weightPackage = /\d\s*KG\s*(?:\([^)]*\))?$/i.test(name)
  if (unit) return /^(KG|KILO|QUILO)$/.test(unit) && !weightPackage
  return /\sKG\s*(?:\([^)]*\))?$/i.test(name) && !weightPackage
}

export function kgTo100gPrice(value) {
  if (value == null || String(value).trim() === '') return ''
  const raw = String(value).trim().replace(/^R\$\s*/, '')
  if (!/^\d+([,.]\d+)?$/.test(raw)) return ''
  const numeric = Number(raw.replace(',', '.'))
  if (!Number.isFinite(numeric) || numeric <= 0) return ''
  // Preço em centavos por kg / 10, arredondado ao centavo mais próximo.
  const cents = Math.round(Math.round(numeric * 100) / 10)
  return (cents / 100).toFixed(2).replace('.', ',')
}

export function productToLabel(item, loja) {
  if (!isKgProduct(item)) return null
  const code = String(item.codigo ?? '').trim()
  if (!/^\d{1,12}$/.test(code)) return null
  return {
    id: 'kg-' + code,
    name: String(item.nome ?? '').trim().replace(/\sKG(?=\s*(?:\([^)]*\))?$)/i, '').trim().toLocaleUpperCase('pt-BR'),
    code, price: kgTo100gPrice(item.precoFinal), unit: 'A CADA 100G', copies: '1',
    sourceStore: loja?.nome ?? '', kgPrice: String(item.precoFinal ?? ''),
  }
}

export function upsertKgLabel(rows, label) {
  if (!label) return rows
  const existing = rows.find(row => row.code === label.code)
  if (!existing) return [...rows, label]
  return rows.map(row => row === existing ? { ...row, ...label, id: row.id, copies: Number(row.copies) > 0 ? row.copies : '1' } : row)
}

export const EXAMPLE_LABEL_SOURCE = '5403 | TEMPERO ALHO/SALSA/CEBOLA KG | 79,90\n3047 | CHIMICHURRI C/ PIMENTA KG | 69,90\n3168 | TEMPERO SALSA/CEBOLA/BACON KG | 69,90'

export function productSourceLine(item) {
  if (!isKgProduct(item)) return ''
  const code = String(item.codigo ?? '').trim()
  if (!/^\d{1,12}$/.test(code)) return ''
  const name = String(item.nome ?? '').trim().replace(/\sKG(?=\s*(?:\([^)]*\))?$)/i, '').trim()
  const raw = String(item.precoFinal ?? '').trim()
  return [code, name + ' KG', raw.replace('.', ',')].join(' | ')
}

export function labelsToSource(rows) {
  return rows.map(row => {
    const n = Number(String(row.price).replace(',', '.'))
    const kg = row.kgPrice && kgTo100gPrice(row.kgPrice) === labelPrice(row.price) ? row.kgPrice : (row.price && Number.isFinite(n) ? (Math.round(n * 100) / 10).toFixed(2) : '')
    return [row.code, row.name + ' KG', String(kg).replace('.', ',')].join(' | ')
  }).join('\n')
}

export function parseLabelSource(source, previous = []) {
  const rows = [], errors = []
  const previousByCode = new Map()
  const reservedIds = new Set(previous.map(row => row.id))
  const usedIds = new Set()
  for (const row of previous) {
    if (!previousByCode.has(row.code)) previousByCode.set(row.code, [])
    previousByCode.get(row.code).push(row)
  }
  const occurrences = new Map()
  String(source || '').split(/\r?\n/).forEach((line, index) => {
    if (!line.trim()) return
    const parts = line.includes('|') || line.includes(';') || line.includes('\t')
      ? line.split(/[|;\t]/).map(x => x.trim())
      : line.trim().match(/^(\d+)\s+(.+?)\s+(\d+(?:[,.]\d{1,2})?)$/)?.slice(1) || []
    const [code, name, price] = parts
    if (parts.length !== 3 || !/^\d{1,12}$/.test(code || '') || !isKgProduct({ nome: name })) {
      errors.push('Linha ' + (index + 1) + ': informe código | nome KG | preço por kg (somente granel).')
      return
    }
    const value = kgTo100gPrice(price)
    if (!value || !labelPrice(value)) { errors.push('Linha ' + (index + 1) + ': preço por kg inválido.'); return }
    const labelName = name.replace(/\sKG(?=\s*(?:\([^)]*\))?$)/i, '').trim().toLocaleUpperCase('pt-BR')
    if (labelName.length > 70 || !labelName) { errors.push('Linha ' + (index + 1) + ': nome inválido (até 70 caracteres).'); return }
    // Cada ocorrência é uma etiqueta independente, inclusive códigos repetidos.
    const occurrence = occurrences.get(code) || 0
    occurrences.set(code, occurrence + 1)
    const old = previousByCode.get(code)?.[occurrence]
    let id = old?.id
    if (!id || usedIds.has(id)) {
      const base = 'kg-' + code + '-' + (occurrence + 1)
      id = base
      let suffix = 1
      while (usedIds.has(id) || reservedIds.has(id)) id = base + '-' + suffix++
    }
    usedIds.add(id)
    rows.push({ id, code, name: labelName, price: value, unit: 'A CADA 100G', copies: old?.copies ?? '1', kgPrice: price })
  })
  return { rows, errors }
}

export function readLabelDraft(storage, fallback = '') {
  try { return storage.getItem(DRAFT_STORAGE_KEY) ?? fallback }
  catch { return fallback }
}

// Não há limite de produtos na entrada: apenas 12 etiquetas por folha.
export function addProductToSource(source, item) {
  const line = productSourceLine(item)
  if (!line) return { source, status: 'invalid' }
  const base = String(source || '').trimEnd()
  return { source: base ? base + '\n' + line : line, status: 'added' }
}
