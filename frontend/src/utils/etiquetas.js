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
