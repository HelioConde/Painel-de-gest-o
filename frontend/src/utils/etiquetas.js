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

export function readLabels(storage, key = STORAGE_KEY) {
  try {
    const raw = storage.getItem(key)
    if (raw !== null) {
      const rows = JSON.parse(raw)
      if (Array.isArray(rows) && rows.every(row => row && ['id', 'name', 'code', 'price', 'unit', 'copies'].every(key => typeof row[key] === 'string'))) return key === BAKERY_STORAGE_KEY ? rows.map(migrateBakeryLabel) : rows
    }
  } catch { /* armazenamento indisponível */ }
  return []
}

// A API usada pelos Cartazes informa nome, código e preço final por produto.
// Unidade explícita prevalece; sem ela, KG pode aparecer no meio da descrição.
// Não confundir indicação de venda a granel com embalagem de peso fixo.
export function isKgProduct(item) {
  const unit = String(item?.unidade ?? item?.unidadeVenda ?? item?.unidadeMedida ?? item?.unidade_venda ?? '').trim().toUpperCase()
  const name = String(item?.nome ?? '').trim()
  const weightPackage = /\d\s*(?:KG|KILO|QUILO)\b/i.test(name)
  if (unit) return /^(KG|KILO|QUILO)$/.test(unit) && !weightPackage
  return /\b(?:KG|KILO|QUILO)\b/i.test(name) && !weightPackage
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
    name: stripBakeryUnit(item.nome, 'KG').toLocaleUpperCase('pt-BR'),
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
  const name = stripBakeryUnit(item.nome, 'KG')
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

export function parseLabelSource(source, previous = [], model = 'granel') {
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
    const bakery = model === 'padaria'
    const unit = bakery ? bakerySaleUnit({ nome: name }) : (isKgProduct({ nome: name }) ? 'KG' : '')
    if (parts.length !== 3 || !/^\d{1,12}$/.test(code || '') || !unit) {
      errors.push('Linha ' + (index + 1) + ': informe código | nome ' + (bakery ? 'KG ou UN | preço de venda.' : 'KG | preço por kg (somente empório).'))
      return
    }
    const value = unit === 'KG' ? kgTo100gPrice(price) : labelPrice(price)
    if (!value || !labelPrice(value) || Number(String(price).replace(',', '.')) <= 0) { errors.push('Linha ' + (index + 1) + ': preço inválido.'); return }
    const labelName = stripBakeryUnit(name, unit).trim().toLocaleUpperCase('pt-BR')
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
    rows.push({ id, code, name: labelName, price: value, unit: bakery ? BAKERY_UNIT_TEXT[unit] : 'A CADA 100G', copies: old?.copies ?? '1', kgPrice: unit === 'KG' ? price : '' })
  })
  return { rows, errors }
}

export function readLabelDraft(storage, fallback = '', key = DRAFT_STORAGE_KEY) {
  try { return storage.getItem(key) ?? fallback }
  catch { return fallback }
}

// Não há limite de produtos na entrada: apenas 12 etiquetas por folha.
export function addProductToSource(source, item, model = 'granel') {
  const line = model === 'padaria' ? bakeryProductSourceLine(item) : productSourceLine(item)
  if (!line) return { source, status: 'invalid' }
  const base = String(source || '').trimEnd()
  return { source: base ? base + '\n' + line : line, status: 'added' }
}

export const BAKERY_STORAGE_KEY = 'primor-etiquetas-padaria-v1'
export const BAKERY_DRAFT_KEY = 'primor-etiquetas-padaria-entrada-v1'
export const BAKERY_EXAMPLE = '500 | PÃO FRANCÊS KG | 10,90\n1290 | ROSCA CREME KG | 35,90\n999001 | SONHO DE CREME UN | 3,99'
export const BAKERY_UNIT_TEXT = { KG: 'A CADA 100G', UN: 'UNIDADE', BD: 'BANDEJA', PC: 'PACOTE' }

const normalizeBakery = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().trim()
const unitAliases = { KG:'KG', KILO:'KG', QUILO:'KG', UN:'UN', UND:'UN', UNID:'UN', UNIDADE:'UN', BD:'BD', BANDEJA:'BD', PC:'PC', PCT:'PC', PACOTE:'PC' }
const bakerySuffix = /\s(KG|KILO|QUILO|UN|UND|UNID|UNIDADE|BD|BANDEJA|PC|PCT|PACOTE)\s*$/i
function stripBakeryUnit(name, unit = 'KG') {
  const text = String(name ?? '').trim()
  // Remove KG isolado também no meio de nomes como SALG QUIBE KG FRITO.
  // Conserva pesos de embalagem quando a venda é por unidade.
  return (unit === 'KG' ? text.replace(/\b(?:KG|KILO|QUILO)\b/gi, ' ') : text.replace(/\s(?:UN|UND|UNID|UNIDADE|BD|BANDEJA|PC|PCT|PACOTE)\s*$/i, '')).replace(/\s+/g, ' ').trim()
}
export function bakerySaleUnit(item) {
  const explicit = normalizeBakery(item?.unidade ?? item?.unidadeVenda ?? item?.unidadeMedida ?? item?.unidade_venda)
  const name = String(item?.nome ?? '').trim()
  if (explicit) return unitAliases[explicit] || ''
  const suffix = name.match(bakerySuffix)?.[1]?.toUpperCase()
  if (suffix && unitAliases[suffix] !== 'KG') return unitAliases[suffix] || ''
  if (isKgProduct({ nome: name })) return 'KG'
  return ''
}
export function bakeryProductSourceLine(item) {
  const unit = bakerySaleUnit(item)
  const code = String(item?.codigo ?? '').trim()
  if (!unit || !/^\d{1,12}$/.test(code)) return ''
  const name = unit === 'KG' ? stripBakeryUnit(item.nome) : String(item.nome ?? '').replace(/\s(?:UN|UND|UNID|UNIDADE|BD|BANDEJA|PC|PCT|PACOTE)\s*$/i, '').trim()
  return [code, name + ' ' + unit, String(item.precoFinal ?? '').replace('.', ',')].join(' | ')
}
// Migra etiquetas antigas por KG exatamente uma vez, mantendo código e cópias.
// Não altera valores inválidos: deixa a revisão bloquear a impressão.
export function migrateBakeryLabel(row) {
  if (row.unit !== 'POR KG') return row
  const converted = kgTo100gPrice(row.price)
  if (!converted || !labelPrice(converted)) return { ...row, unit: 'A CADA 100G', kgPrice: String(row.price ?? ''), price: '' }
  return { ...row, unit: 'A CADA 100G', kgPrice: String(row.price), price: converted }
}
export function bakeryLabelsToSource(rows) {
  return rows.map(original => {
    const row = migrateBakeryLabel(original)
    const unit = Object.keys(BAKERY_UNIT_TEXT).find(key => BAKERY_UNIT_TEXT[key] === row.unit) || ''
    if (unit === 'KG') return labelsToSource([row])
    return [row.code, row.name + ' ' + unit, String(row.price).replace('.', ',')].join(' | ')
  }).join('\n')
}
// A classificação visual não altera a unidade nem o preço.
export function bakeryCategory(name) {
  const text = normalizeBakery(name).replace(/[^A-Z0-9 ]/g, ' ')
  if (/\b(BOLO|BOLOS|TORTA|TORTAS|CUPCAKE|MUFFIN|BROWNIE|ROC AMBOLE|ROCAMBOLE)\b/.test(text)) return 'bolo'
  if (/\b(SONHO|SONHOS|BRIGADEIRO|BEIJINHO|QUINDIM|CAROLINA|BOMBA|DOCE|DOCES|CHURROS|PUDIM)\b/.test(text) && !/\b(PAO|ROSCA)\b/.test(text)) return 'doce'
  if (/\b(COXINHA|EMPADA|EMPADAO|ESFIHA|ESFIRRA|PASTEL|QUIBE|KIBE|SALGADO|SALGADOS|ENROLADINHO|RISSOLE)\b/.test(text)) return 'salgado'
  if (/\b(BISCOITO|BISCOITOS|COOKIE|COOKIES|SEQUILHO|SEQUILHOS|BROA|BROAS|ROSQUINHA)\b/.test(text)) return 'biscoito'
  if (/\b(ROSCA|ROSCAS|CROISSANT|CROISSANTS|BRIOCHE|PANETONE|CHOCOTONE)\b/.test(text) || /\bPAO DOCE\b/.test(text)) return 'massa'
  if (/\b(PAO|PAES|BAGUETE|BAGUETES|CIABATTA|TORRADA)\b/.test(text)) return 'pao'
  return 'pao'
}
