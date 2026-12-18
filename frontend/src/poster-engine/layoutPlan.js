import { getPosterGeometry } from './formatGeometry.js'
import { effectiveMax, fitSingleLine, lineHeightMm } from './textFit.js'
import { estimateTextMeasure } from './textMeasure.js'

const CONTENT_FIELDS = ['description', 'subdescription', 'complement', 'unit']
const EPSILON = 0.01
const MAX_DESCRIPTION_LINES = 4

const ACCENT_PATTERN = /[À-ÖØ-öø-ÿ\u0300-\u036f]/
const GENERIC_DESCRIPTION_PATTERN = /^(?:CREME DENTAL|CREME PARA PENTEAR|AZEITE DE OLIVA|BISCOITO RECHEADO|LIMPADOR PERFUMADO|DESODORANTE AEROSSOL|SUPLEMENTO HIDROTÔNICO|WHEY PROTEIN|FARINHA DE ARROZ|SUCO MISTO|BATATA PALHA|MILHO VERDE)$/i
const LIGHT_COMPLEMENT_PATTERN = /^(?:POTE|SACHÊ|SACHE|PERFUMES?|JUNTINHOS|TRADICIONAL(?:\s*\/\s*ORIGINAL)?|ORIGINAL|CLÁSSICO|CLASSICO|TIPO \d+|RECHEADO|MINI BOLO)$/i

function hasAccent(text) {
  const value = String(text || '')
  return ACCENT_PATTERN.test(value) || ACCENT_PATTERN.test(value.normalize('NFD'))
}

function styleForContentField(field, text, product, baseStyle) {
  let scale = baseStyle.scale ?? 1

  // Marca/subdescrição continua como referência visual. Descrições genéricas e
  // complementos cedem espaço para criar hierarquia semântica mais clara.
  if (field === 'description' && product.subdescription && GENERIC_DESCRIPTION_PATTERN.test(text)) {
    scale *= 0.82
  }
  if (field === 'complement') {
    // Complemento nunca deve competir com a descrição e a subdescrição.
    // Ex.: "UVA PRETA" permanece maior que "SEM SEMENTES".
    scale *= LIGHT_COMPLEMENT_PATTERN.test(text) ? 0.46 : 0.5
  }

  // Fontes condensadas com line-height menor que 1 podem cortar acentos no topo.
  // A reserva é feita no próprio planejamento para preview e impressão coincidirem.
  const lineHeight = hasAccent(text) ? Math.max(baseStyle.lineHeight || 1, 1.24) : baseStyle.lineHeight

  return { ...baseStyle, scale, lineHeight }
}

function percent(value, total) {
  return total ? (value / total) * 100 : 0
}

function toMmBox(box, geometry) {
  return {
    x: (box.x / 100) * geometry.poster.widthMm,
    y: (box.y / 100) * geometry.poster.heightMm,
    width: (box.width / 100) * geometry.poster.widthMm,
    height: (box.height / 100) * geometry.poster.heightMm,
    alignX: box.alignX || 'center',
    alignY: box.alignY || 'center',
  }
}

function alignedX(box, itemWidth) {
  if (box.alignX === 'left') return box.x
  if (box.alignX === 'right') return box.x + box.width - itemWidth
  return box.x + ((box.width - itemWidth) / 2)
}

function alignedY(box, itemHeight) {
  if (box.alignY === 'top') return box.y
  if (box.alignY === 'bottom') return box.y + box.height - itemHeight
  return box.y + ((box.height - itemHeight) / 2)
}

function measureLine(text, style, fontSizeMm, measure) {
  const measured = measure(text, { ...style, fontSizeMm })
  return {
    fontSizeMm: Number(fontSizeMm.toFixed(3)),
    widthMm: measured.widthMm,
    heightMm: Math.max(measured.heightMm, lineHeightMm(style, fontSizeMm)),
  }
}

function stackHeight(lines, gapMm) {
  if (!lines.length) return 0
  return lines.reduce((total, line) => total + line.heightMm, 0) + Math.max(0, lines.length - 1) * gapMm
}

function fitConfiguredLine(line, maxHeightMm, measure) {
  return {
    ...line,
    ...fitSingleLine({
      text: line.text,
      style: line.style,
      maxWidthMm: line.maxWidthMm,
      maxHeightMm,
      measure,
    }),
  }
}

function fitFixedLine(line, measure) {
  const fontSizeMm = effectiveMax(line.style)
  return {
    ...line,
    ...measureLine(line.text, line.style, fontSizeMm, measure),
    fixedSize: true,
  }
}

function fitPhysicalLine(line, maxHeightMm, measure) {
  const scale = Math.max(line.style.scale ?? 1, 0.01)
  const lineHeight = Math.max(line.style.lineHeight || 1, 0.01)
  const physicalFontMax = maxHeightMm / lineHeight
  const compactLength = String(line.text || '').replace(/\s/g, '').length
  const growthFactor = compactLength <= 5 ? 1.18 : compactLength <= 8 ? 1.45 : 1.62
  const configuredMax = effectiveMax(line.style)
  const growthCeilingMm = configuredMax * growthFactor

  const expandedStyle = {
    ...line.style,
    fontMax: Math.max(
      line.style.fontMax,
      Math.min(physicalFontMax, growthCeilingMm) / scale,
    ),
  }

  const fitted = fitSingleLine({
    text: line.text,
    style: expandedStyle,
    maxWidthMm: line.maxWidthMm,
    maxHeightMm,
    measure,
  })

  return {
    ...line,
    fontSizeMm: fitted.fontSizeMm,
    widthMm: fitted.widthMm,
    heightMm: fitted.heightMm,
    fits: fitted.fits,
  }
}

function shrinkStackToHeight(lines, maxHeightMm, gapMm, measure) {
  if (!lines.length || stackHeight(lines, gapMm) <= maxHeightMm + EPSILON) return lines

  const fixedLines = lines.filter((line) => line.fixedSize)
  const scalableLines = lines.filter((line) => !line.fixedSize)
  const gapsHeightMm = Math.max(0, lines.length - 1) * gapMm
  const fixedHeightMm = fixedLines.reduce((total, line) => total + line.heightMm, 0)
  const scalableHeightLimitMm = Math.max(
    0,
    maxHeightMm - fixedHeightMm - gapsHeightMm,
  )

  let low = 0
  let high = 1
  let best = 0

  for (let iteration = 0; iteration < 28; iteration += 1) {
    const factor = (low + high) / 2
    const candidate = scalableLines.map((line) => {
      const minimum = Math.max(0.6, line.style.fontMin)
      const fontSizeMm = minimum + ((line.fontSizeMm - minimum) * factor)
      return {
        ...line,
        ...measureLine(line.text, line.style, fontSizeMm, measure),
      }
    })

    const candidateHeightMm = candidate.reduce((total, line) => total + line.heightMm, 0)

    if (candidateHeightMm <= scalableHeightLimitMm + EPSILON) {
      best = factor
      low = factor
    } else {
      high = factor
    }
  }

  return lines.map((line) => {
    if (line.fixedSize) return line

    const minimum = Math.max(0.6, line.style.fontMin)
    const fontSizeMm = minimum + ((line.fontSizeMm - minimum) * best)
    return {
      ...line,
      ...measureLine(line.text, line.style, fontSizeMm, measure),
    }
  })
}

// Divide as palavras em `k` linhas contíguas, equilibrando o comprimento para
// que nenhuma linha fique muito mais larga que as outras.
function balancedPartition(words, k) {
  const results = []
  const n = words.length
  const recurse = (start, remaining, acc) => {
    if (remaining === 1) { results.push([...acc, words.slice(start).join(' ')]); return }
    for (let end = start + 1; end <= n - (remaining - 1); end += 1) {
      recurse(end, remaining - 1, [...acc, words.slice(start, end).join(' ')])
    }
  }
  recurse(0, k, [])

  let best = results[0]
  let bestCost = Infinity
  for (const parts of results) {
    const cost = Math.max(...parts.map((part) => part.length))
    if (cost < bestCost - EPSILON) { bestCost = cost; best = parts }
  }
  return best
}

// Quebra o nome (descrição) em quantas linhas derem a MAIOR fonte possível
// dentro da altura disponível. O sufixo da gramatura (" - KG") acompanha a
// última linha. Todas as linhas do bloco saem no mesmo tamanho.
function wrapDescription(name, suffix, style, copyWidth, availHeightMm, gapMm, measure) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const withSuffix = (rows) => rows.map((text, index) => (index === rows.length - 1 ? `${text}${suffix}` : text))
  const minLineHeightMm = style.fontMin * (style.lineHeight || 1)

  let chosen = null
  for (let k = 1; k <= Math.min(words.length, MAX_DESCRIPTION_LINES); k += 1) {
    const rows = withSuffix(balancedPartition(words, k))
    const perRowMaxMm = (availHeightMm - (gapMm * (k - 1))) / k
    if (perRowMaxMm < minLineHeightMm - EPSILON) continue

    const fitted = rows.map((text) => fitPhysicalLine({ field: 'description', text, style, maxWidthMm: copyWidth }, perRowMaxMm, measure))
    const fontSizeMm = Math.min(...fitted.map((line) => line.fontSizeMm))
    if (!chosen || fontSizeMm > chosen.fontSizeMm + EPSILON) chosen = { rows, fontSizeMm }
  }

  if (!chosen) chosen = { rows: withSuffix([words.join(' ')]), fontSizeMm: style.fontMin }

  // Uniformiza o tamanho em todas as linhas do bloco.
  return chosen.rows.map((text) => ({
    field: 'description',
    text,
    style,
    maxWidthMm: copyWidth,
    ...measureLine(text, style, chosen.fontSizeMm, measure),
  }))
}

function createContentLines(product, template, contentBox, measure) {
  // As placas físicas usam quase toda a largura útil para o nome do produto.
  // Reservamos apenas uma pequena folga lateral para evitar encostar na moldura.
  const copyWidth = contentBox.width * 0.97
  const gapMm = (template.contentBox.gap || 0) / 100 * contentBox.height
  const copyBox = {
    ...contentBox,
    x: contentBox.x + ((contentBox.width - copyWidth) / 2),
    width: copyWidth,
  }

  // A gramatura sempre gruda com " - " no ÚLTIMO campo com texto (complemento;
  // se vazio, subdescrição; se vazio, descrição), encolhendo a linha combinada
  // para caber, do mesmo jeito que o operador faz na mão. Ela só cai em linha
  // própria quando a linha combinada não cabe na largura NEM na fonte mínima
  // (placa muito estreita) — nesse caso separar é a única forma de não vazar.
  const unit = String(product.unit || '').trim()
  const anchorField = ['complement', 'subdescription', 'description']
    .find((field) => String(product[field] || '').trim())
  const anchorText = anchorField ? String(product[anchorField]).trim() : ''
  const anchorStyle = anchorField
    ? styleForContentField(anchorField, anchorText, product, template.textStyles[anchorField])
    : null
  const inlineText = `${anchorText} - ${unit}`
  // Cabe na fonte mínima? Então gruda e deixa o ajuste normal encolher a linha.
  // A descrição quebra em linhas, então basta a ÚLTIMA palavra + gramatura caber
  // (a quebra sempre consegue isolar a última palavra na linha de baixo). Já
  // subdescrição/complemento são uma linha só: o texto inteiro precisa caber.
  const glueProbeText = anchorField === 'description'
    ? `${anchorText.split(/\s+/).pop()} - ${unit}`
    : inlineText
  const inlineMinFontMm = Math.max(0.6, anchorStyle?.fontMin ?? 0)
  const inlineUnit = Boolean(
    anchorField && unit
    && measure(glueProbeText, { ...anchorStyle, fontSizeMm: inlineMinFontMm }).widthMm <= copyWidth + EPSILON,
  )

  // Se a gramatura grudou na descrição (único campo), o sufixo acompanha a
  // última linha da quebra; nos outros campos a descrição é só o nome.
  const descSuffix = anchorField === 'description' && inlineUnit ? ` - ${unit}` : ''
  const descStyle = styleForContentField('description', product.description, product, template.textStyles.description)

  // Demais campos (subdescrição, complemento, gramatura solta) no tamanho configurado.
  const otherLines = CONTENT_FIELDS
    .filter((field) => field !== 'description' && product[field] && !(field === 'unit' && inlineUnit))
    .map((field) => ({
      field,
      text: field === anchorField && inlineUnit ? inlineText : product[field],
      style: styleForContentField(field, product[field], product, template.textStyles[field]),
      maxWidthMm: field === 'unit' ? contentBox.width : copyWidth,
    }))
    .map((line) => (line.field === 'unit' ? fitFixedLine(line, measure) : fitConfiguredLine(line, contentBox.height, measure)))

  // A descrição (o nome, que domina a placa) enche a altura que sobra, quebrando
  // em quantas linhas derem o maior tamanho de fonte possível.
  const otherHeightMm = stackHeight(otherLines, gapMm)
  const descAvailMm = Math.max(
    descStyle.fontMin * (descStyle.lineHeight || 1),
    contentBox.height - otherHeightMm - (otherLines.length ? gapMm : 0),
  )
  const descLines = product.description
    ? wrapDescription(product.description, descSuffix, descStyle, copyWidth, descAvailMm, gapMm, measure)
    : []

  let fittedLines = [...descLines, ...otherLines]

  // Se o conjunto ultrapassar a altura, reduz proporcionalmente.
  fittedLines = shrinkStackToHeight(fittedLines, contentBox.height, gapMm, measure)

  const totalHeight = stackHeight(fittedLines, gapMm)
  let cursorY = alignedY(contentBox, totalHeight)
  const planned = []

  fittedLines.forEach((line, index) => {
    const horizontalBox = line.field === 'unit' ? contentBox : copyBox
    planned.push({
      ...line,
      key: `${line.field}-${index}`,
      x: alignedX(horizontalBox, line.widthMm),
      y: cursorY,
    })
    cursorY += line.heightMm + gapMm
  })

  return {
    lines: planned,
    copyWidthMm: copyWidth,
    copyHeightMm: contentBox.height,
    gapMm,
  }
}

function createPrice(product, template, priceBox, measure) {
  const style = template.textStyles.price
  const text = product.price || ''
  const strokeMm = 0.12
  // Preço das placas reais é grande e praticamente sem contorno.
  // Mantemos uma margem física pequena só para evitar corte na impressão.
  const verticalSafetyMm = 0.35
  const availableHeightMm = Math.max(style.fontMin, priceBox.height - ((strokeMm + verticalSafetyMm) * 2))
  // Price ceilings are physical: a larger grid has a larger priceBox and can use a larger type size.
  // The binary fit below still constrains the full text, including comma, cents and outline.
  const physicalFontCap = (availableHeightMm / Math.max(style.lineHeight, 0.7)) * (style.scale ?? 1)
  const priceStyle = {
    ...style,
    fontMax: Math.max(style.fontMax, physicalFontCap / Math.max(style.scale ?? 1, 0.01)),
  }
  const rawFit = fitSingleLine({
    text: text || ' ',
    style: priceStyle,
    maxWidthMm: Math.max(style.fontMin, priceBox.width - (strokeMm * 2)),
    maxHeightMm: availableHeightMm,
    measure,
  })
  const characters = text.replace(/\s/g, '').length
  const characterScale = characters <= 4 ? 1 : characters === 5 ? 0.9 : Math.max(0.68, 1 - ((characters - 4) * 0.1))
  let fontSizeMm = Math.max(style.fontMin, rawFit.fontSizeMm * characterScale)
  let measured = measure(text || ' ', { ...priceStyle, fontSizeMm })
  let contentHeightMm = Math.max(measured.heightMm, lineHeightMm(priceStyle, fontSizeMm))
  const widthRatio = (priceBox.width - (strokeMm * 2)) / measured.widthMm
  const heightRatio = availableHeightMm / contentHeightMm
  if (widthRatio < 1 || heightRatio < 1) {
    fontSizeMm = Math.max(style.fontMin, fontSizeMm * Math.min(widthRatio, heightRatio))
  }
  fontSizeMm = Math.floor(fontSizeMm * 1000) / 1000
  measured = measure(text || ' ', { ...priceStyle, fontSizeMm })
  contentHeightMm = Math.max(measured.heightMm, lineHeightMm(priceStyle, fontSizeMm))
  const heightMm = contentHeightMm + ((strokeMm + verticalSafetyMm) * 2)
  const widthMm = measured.widthMm + (strokeMm * 2)
  const [integer = '', decimal = ''] = text.split(',')
  return {
    text,
    integer,
    decimal,
    fontSizeMm: Number(fontSizeMm.toFixed(3)),
    widthMm,
    heightMm,
    x: alignedX(priceBox, widthMm),
    y: alignedY(priceBox, heightMm),
    style: priceStyle,
    characterScale,
  }
}

function relativeToBox(line, box, geometry) {
  const globalX = percent(line.x, geometry.poster.widthMm)
  const globalY = percent(line.y, geometry.poster.heightMm)
  return {
    ...line,
    globalX,
    globalY,
    x: percent(line.x - box.x, box.width),
    y: percent(line.y - box.y, box.height),
    width: percent(line.widthMm, box.width),
    height: percent(line.heightMm, box.height),
  }
}

export function createPosterLayout({ product, template, format, measure = estimateTextMeasure }) {
  const geometry = getPosterGeometry(format)
  const contentBox = toMmBox(template.contentBox, geometry)
  const priceBox = toMmBox(template.priceBox, geometry)
  const content = createContentLines(product, template, contentBox, measure)
  const price = createPrice(product, template, priceBox, measure)
  return {
    version: 1,
    productId: product.id,
    geometry,
    content: { ...content, box: template.contentBox, lines: content.lines.map((line) => relativeToBox(line, contentBox, geometry)) },
    price: { ...price, box: template.priceBox, ...relativeToBox(price, priceBox, geometry) },
  }
}

export function createPosterLayouts(products, template, format, measure) {
  return Object.fromEntries(products.map((product) => [product.id, createPosterLayout({ product, template, format, measure })]))
}
