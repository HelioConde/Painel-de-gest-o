export const LABELS_PER_SHEET = 12
export const STORAGE_KEY = 'primor-etiquetas-v1'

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
  return INITIAL_LABELS.map(label => ({ ...label }))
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
