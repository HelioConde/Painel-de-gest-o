import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { POSTER_FORMATS } from '../config/posterFormats.js'
import { createPosterLayout } from './layoutPlan.js'
import { parseProductLine } from './parseProduct.js'
import { estimateTextMeasure } from './textMeasure.js'

const PARSER_FIXTURES = [
  ['Pão Francês kg 10,90', 'PÃO FRANCÊS', '', '', 'KG', '10,90'],
  ['Cerveja Heineken Long Neck 300ml 5,99', 'CERVEJA', 'HEINEKEN', 'LONG NECK', '300ML', '5,99'],
  ['Coca Cola Zero 2L 9,99', 'COCA COLA', 'ZERO', '', '2L', '9,99'],
  ['Leite Condensado Moça 395g 7,49', 'LEITE CONDENSADO', 'MOÇA', '', '395G', '7,49'],
  ['Sabão em Pó Tixan Ypê Maciez Rosa 1,6kg 24,90', 'SABÃO EM PÓ', 'TIXAN', 'YPÊ MACIEZ ROSA', '1,6KG', '24,90'],
  ['Tixan Ypê 1,6kg 24,90', 'TIXAN YPÊ', '', '', '1,6KG', '24,90'],
  ['Amstel 350ml 4,99', 'AMSTEL', '', '', '350ML', '4,99'],
  ['Limpol Limão 500ml 3,99', 'LIMPOL', 'LIMÃO', '', '500ML', '3,99'],
  ['Arroz Tipo 1 5kg 19,90', 'ARROZ', 'TIPO', '1', '5KG', '19,90'],
  ['Biscoito Recheado Chocolate 140g 4,99', 'BISCOITO RECHEADO', 'CHOCOLATE', '', '140G', '4,99'],
  ['Café Torrado Moído 500g 18,90', 'CAFÉ', 'TORRADO', 'MOÍDO', '500G', '18,90'],
  ['Açúcar Cristal 5kg 17,99', 'AÇÚCAR', 'CRISTAL', '', '5KG', '17,99'],
  ['Óleo Soja 900ml 8,49', 'ÓLEO', 'SOJA', '', '900ML', '8,49'],
  ['Iogurte Natural 170g 3,99', 'IOGURTE', 'NATURAL', '', '170G', '3,99'],
  ['Margarina com Sal 500g 7,99', 'MARGARINA COM', 'SAL', '', '500G', '7,99'],
  ['Batata Lavada kg 6,99', 'BATATA', 'LAVADA', '', 'KG', '6,99'],
  ['Filé Peito Frango kg 19,90', 'FILÉ', 'PEITO', 'FRANGO', 'KG', '19,90'],
  ['Pizza Primor Grande und 29,99', 'PIZZA', 'PRIMOR', 'GRANDE', 'UND', '29,99'],
  ['Água Sanitária 2L 4,99', 'ÁGUA', 'SANITÁRIA', '', '2L', '4,99'],
  ['Sabonete Dove 90g 4,49', 'SABONETE', 'DOVE', '', '90G', '4,49'],
]

function createTestTemplate() {
  const text = (fontMin, fontMax, scale = 1) => ({ fontMin, fontMax, fontWeight: 900, lineHeight: 0.94, letterSpacing: 0, scale })
  return {
    contentBox: { x: 10, y: 8, width: 80, height: 52, alignX: 'center', alignY: 'center', gap: 2 },
    priceBox: { x: 12, y: 68, width: 76, height: 20, alignX: 'center', alignY: 'center' },
    textStyles: {
      description: text(3.2, 15), subdescription: text(3.2, 15), complement: text(3.2, 15),
      unit: text(2.8, 10, 0.72), price: text(7, 34),
    },
  }
}

test('mantém 20 fixtures de entrada de produto com campos determinísticos', () => {
  PARSER_FIXTURES.forEach(([line, description, subdescription, complement, unit, price], index) => {
    const product = parseProductLine(line, index)
    assert.deepEqual(
      [product.description, product.subdescription, product.complement, product.unit, product.price],
      [description, subdescription, complement, unit, price],
      line,
    )
  })
})



test('mantém conectores no fim da linha anterior em vez de iniciar uma nova linha', () => {
  const pao = parseProductLine('Pão de queijo kg 20,90')
  assert.deepEqual(
    [pao.description, pao.subdescription, pao.complement],
    ['PÃO DE', 'QUEIJO', ''],
  )

  const creme = parseProductLine('Creme para pentear 300ml 8,99')
  assert.equal(creme.description, 'CREME PARA PENTEAR')

  const margarina = parseProductLine('Margarina com Sal 500g 7,99')
  assert.deepEqual(
    [margarina.description, margarina.subdescription, margarina.complement],
    ['MARGARINA COM', 'SAL', ''],
  )
})

test('produz um plano determinístico dentro das contentBox e priceBox independentes', () => {
  const format = POSTER_FORMATS.A4X2_CIMA_BAIXO
  const template = createTestTemplate()
  const product = parseProductLine('Cerveja Heineken Long Neck 300ml 999,90')
  const first = createPosterLayout({ product, template, format, measure: estimateTextMeasure })
  const second = createPosterLayout({ product, template, format, measure: estimateTextMeasure })
  assert.deepEqual(first, second)
  first.content.lines.forEach((line) => {
    assert.ok(line.x >= -0.01)
    assert.ok(line.x + line.width <= 100.01)
    assert.ok(line.y >= -0.01)
    assert.ok(line.y + line.height <= 100.01)
  })
  assert.ok(first.price.x >= -0.01)
  assert.ok(first.price.x + first.price.width <= 100.01)
  assert.ok(first.price.y >= -0.01)
  assert.ok(first.price.y + first.price.height <= 100.01)
  assert.ok(first.price.fontSizeMm < template.textStyles.price.fontMax)
})

test('reduz o preço longo sem alterar o plano superior', () => {
  const format = POSTER_FORMATS.A4
  const template = createTestTemplate()
  const base = parseProductLine('Cerveja Heineken Long Neck 300ml 5,99')
  const long = { ...base, price: '999,90' }
  const basePlan = createPosterLayout({ product: base, template, format, measure: estimateTextMeasure })
  const longPlan = createPosterLayout({ product: long, template, format, measure: estimateTextMeasure })
  assert.deepEqual(basePlan.content.lines, longPlan.content.lines)
  assert.ok(longPlan.price.fontSizeMm < basePlan.price.fontSizeMm)
})

test('mantém o complemento menor que a subdescrição', () => {
  const template = createTestTemplate()
  const product = {
    description: 'UVA', subdescription: 'PRETA', complement: 'SEM SEMENTES', unit: '500G', price: '7,99',
  }
  const plan = createPosterLayout({ product, template, format: POSTER_FORMATS.A3, measure: estimateTextMeasure })
  const subdescription = plan.content.lines.find((line) => line.field === 'subdescription')
  const complement = plan.content.lines.find((line) => line.field === 'complement')
  assert.ok(complement.fontSizeMm <= subdescription.fontSizeMm * 0.6)
})

test('usa o máximo físico disponível com gramatura unida ao complemento curto', () => {
  const template = createTestTemplate()
  template.contentBox = { ...template.contentBox, width: 82, height: 52 }
  const product = parseProductLine('Cerveja Heineken Long Neck 300ml 5,99')
  const plan = createPosterLayout({ product, template, format: POSTER_FORMATS.A4, measure: estimateTextMeasure })
  const copy = plan.content.lines.filter((line) => line.field !== 'unit')
  assert.ok(copy.every((line) => line.fontSizeMm >= template.textStyles[line.field].fontMin))
  assert.ok(copy.every((line) => line.fontSizeMm <= template.textStyles[line.field].fontMax * 1.62 + 0.01))
  assert.equal(plan.content.lines.at(-1).field, 'complement')
  assert.equal(plan.content.lines.at(-1).text, 'LONG NECK - 300ML')
  assert.ok(plan.content.lines.every((line) => line.field !== 'unit'))
  assert.ok(plan.price.width <= 100)
  assert.ok(plan.price.height <= 100)
})

test('junta complemento curto e gramatura na mesma linha, inclusive em formatos compactos', () => {
  const template = createTestTemplate()
  const product = parseProductLine('Panettone Festtone Chocolate 400g 15,99')
  assert.deepEqual([product.description, product.subdescription, product.complement, product.unit],
    ['PANETTONE', 'FESTTONE', 'CHOCOLATE', '400G'])

  for (const format of [POSTER_FORMATS.A4, POSTER_FORMATS.A5, POSTER_FORMATS.A4X4]) {
    const plan = createPosterLayout({ product, template, format, measure: estimateTextMeasure })
    assert.equal(plan.content.lines.find((line) => line.field === 'complement')?.text, 'CHOCOLATE - 400G', format.id)
    assert.ok(!plan.content.lines.some((line) => line.field === 'unit'), format.id)
    assert.ok(plan.content.lines.every((line) => line.x >= -0.01 && line.x + line.width <= 100.01), format.id)
  }

  // A informação original continua separada para edição e importação.
  assert.equal(product.complement, 'CHOCOLATE')
  assert.equal(product.unit, '400G')
})

test('gramatura gruda na subdescrição quando não há complemento (nunca fica solta)', () => {
  const template = createTestTemplate()
  const product = {
    description: 'AMACIANTE', subdescription: 'DOWNY', complement: '', unit: '500ML', price: '9,99',
  }
  const plan = createPosterLayout({ product, template, format: POSTER_FORMATS.A4, measure: estimateTextMeasure })
  assert.ok(!plan.content.lines.some((line) => line.field === 'unit'))
  assert.equal(plan.content.lines.find((line) => line.field === 'subdescription')?.text, 'DOWNY - 500ML')
})

test('gramatura gruda na descrição quando é o único campo (nunca fica solta)', () => {
  const template = createTestTemplate()
  const product = parseProductLine('Pão Francês kg 10,90')
  assert.deepEqual([product.description, product.subdescription, product.complement, product.unit],
    ['PÃO FRANCÊS', '', '', 'KG'])
  const plan = createPosterLayout({ product, template, format: POSTER_FORMATS.A4, measure: estimateTextMeasure })
  assert.ok(!plan.content.lines.some((line) => line.field === 'unit'))
  assert.equal(plan.content.lines.find((line) => line.field === 'description')?.text, 'PÃO FRANCÊS - KG')
})

test('gramatura gruda no complemento mesmo acima de 14 caracteres quando cabe na largura', () => {
  const template = createTestTemplate()
  template.contentBox = { ...template.contentBox, width: 120 }
  const product = {
    description: 'MOLHO', subdescription: 'TOMATE', complement: 'DEZ TRADICIONAL', unit: '300G', price: '0,99',
  }
  const plan = createPosterLayout({ product, template, format: POSTER_FORMATS.A4, measure: estimateTextMeasure })
  assert.ok(!plan.content.lines.some((line) => line.field === 'unit'))
  assert.equal(plan.content.lines.find((line) => line.field === 'complement')?.text, 'DEZ TRADICIONAL - 300G')
})

test('gramatura gruda mesmo em complemento longo; só separa quando falta largura física', () => {
  const template = createTestTemplate()
  const base = {
    description: 'PANETTONE', subdescription: 'FESTTONE',
    complement: 'RECHEIO DE CHOCOLATE EXTRA CREMOSO', unit: '400G', price: '15,99',
  }
  // Complemento longo ainda gruda a gramatura (nunca fica solta) se couber na largura.
  const longPlan = createPosterLayout({ product: base, template, format: POSTER_FORMATS.A4, measure: estimateTextMeasure })
  assert.ok(!longPlan.content.lines.some((line) => line.field === 'unit'))
  assert.equal(longPlan.content.lines.at(-1).text, 'RECHEIO DE CHOCOLATE EXTRA CREMOSO - 400G')

  // Em placa estreita de verdade (não cabe nem na fonte mínima) a gramatura cai em linha própria.
  const narrowTemplate = { ...template, contentBox: { ...template.contentBox, width: 8 } }
  const narrowPlan = createPosterLayout({
    product: { ...base, complement: 'CHOCOLATE' },
    template: narrowTemplate, format: POSTER_FORMATS.A4, measure: estimateTextMeasure,
  })
  assert.equal(narrowPlan.content.lines.at(-2).text, 'CHOCOLATE')
  assert.equal(narrowPlan.content.lines.at(-1).text, '400G')
})

test('gruda a gramatura encolhendo a linha em vez de deixá-la solta (caso real A5)', () => {
  // Template A5 real (números de posterTemplates.js: textScale 1.02, complemento scale 0.5 via styleForContentField).
  const text = (fontMin, fontMax, scale = 1) => ({ fontMin, fontMax, fontWeight: 900, lineHeight: 0.92, letterSpacing: 0, scale })
  const template = {
    contentBox: { x: 9, y: 21, width: 82, height: 44, gap: 2, alignX: 'center', alignY: 'center' },
    priceBox: { x: 10, y: 68, width: 84, height: 28, alignX: 'center', alignY: 'center' },
    textStyles: {
      description: text(3.47, 36.72), subdescription: text(3.47, 36.72), complement: text(3.26, 32.64),
      unit: text(3.06, 15.3, 0.76), price: text(8.16, 40.8),
    },
  }

  // Complemento longo cuja linha combinada não cabe na fonte máxima, mas cabe encolhendo.
  const camarao = { description: 'CAMARÃO', subdescription: 'QUALIMAR', complement: 'CONGELADO CINZA COZIDO', unit: '180 G', price: '14,99' }
  const camaraoPlan = createPosterLayout({ product: camarao, template, format: POSTER_FORMATS.A5, measure: estimateTextMeasure })
  assert.ok(!camaraoPlan.content.lines.some((line) => line.field === 'unit'), 'camarão não deve ter gramatura solta')
  assert.equal(camaraoPlan.content.lines.at(-1).text, 'CONGELADO CINZA COZIDO - 180 G')

  // Sem complemento: gruda na subdescrição.
  const cerveja = { description: 'CERVEJA', subdescription: 'AMSTEL', complement: 'ULTRA PURO MALTE LATA', unit: '269 ML', price: '3,69' }
  const cervejaPlan = createPosterLayout({ product: cerveja, template, format: POSTER_FORMATS.A5, measure: estimateTextMeasure })
  assert.ok(!cervejaPlan.content.lines.some((line) => line.field === 'unit'), 'cerveja não deve ter gramatura solta')
  assert.equal(cervejaPlan.content.lines.at(-1).text, 'ULTRA PURO MALTE LATA - 269 ML')
})

test('quebra a descrição em várias linhas para maximizar o tamanho (caso real A5)', () => {
  const text = (fontMin, fontMax, scale = 1) => ({ fontMin, fontMax, fontWeight: 900, lineHeight: 0.92, letterSpacing: 0, scale })
  const template = {
    contentBox: { x: 9, y: 21, width: 82, height: 44, gap: 2, alignX: 'center', alignY: 'center' },
    priceBox: { x: 10, y: 68, width: 84, height: 28, alignX: 'center', alignY: 'center' },
    textStyles: {
      description: text(3.47, 36.72), subdescription: text(3.47, 36.72), complement: text(3.26, 32.64),
      unit: text(3.06, 15.3, 0.76), price: text(8.16, 40.8),
    },
  }

  // Descrição de duas palavras, sem sub/complemento: empilha em 2 linhas grandes,
  // com a gramatura grudada na última palavra — em vez de 1 linha espremida (~15mm).
  const lagarto = { description: 'LAGARTO BOVINO', subdescription: '', complement: '', unit: 'KG', price: '42,90' }
  const plan = createPosterLayout({ product: lagarto, template, format: POSTER_FORMATS.A5, measure: estimateTextMeasure })
  const desc = plan.content.lines.filter((line) => line.field === 'description')
  assert.equal(desc.length, 2, 'descrição deve quebrar em 2 linhas')
  assert.deepEqual(desc.map((l) => l.text), ['LAGARTO', 'BOVINO - KG'])
  assert.ok(!plan.content.lines.some((line) => line.field === 'unit'), 'gramatura não deve ficar solta')
  assert.ok(desc.every((l) => l.fontSizeMm > 24), `descrição deveria ser grande, veio ${desc.map((l) => l.fontSizeMm)}`)
  assert.ok(Math.abs(desc[0].fontSizeMm - desc[1].fontSizeMm) < 0.01, 'bloco com tamanho uniforme')
})

test('gramatura não fica solta quando a descrição quebra em formato estreito', () => {
  // Anchor = descrição (sem sub/complemento), nome de 2 palavras, formato estreito:
  // "LAGARTO BOVINO - KG" não cabe numa linha, mas "BOVINO - KG" cabe. A gramatura
  // deve grudar na última linha da quebra, não cair solta.
  const template = createTestTemplate()
  template.contentBox = { ...template.contentBox, width: 12 }
  const product = { description: 'LAGARTO BOVINO', subdescription: '', complement: '', unit: 'KG', price: '42,90' }
  const plan = createPosterLayout({ product, template, format: POSTER_FORMATS.A4, measure: estimateTextMeasure })
  assert.ok(!plan.content.lines.some((l) => l.field === 'unit'), 'gramatura não deve ficar solta')
  assert.match(plan.content.lines.filter((l) => l.field === 'description').at(-1).text, / - KG$/)
})

test('não para no teto visual antigo quando a caixa ainda possui espaço físico', () => {
  const template = createTestTemplate()
  template.contentBox = { ...template.contentBox, width: 82, height: 52 }
  template.textStyles.description.fontMax = 48
  template.textStyles.subdescription.fontMax = 48
  template.textStyles.complement.fontMax = 48
  const plan = createPosterLayout({
    product: parseProductLine('Cerveja Heineken Long Neck 300ml 5,99'),
    template,
    format: POSTER_FORMATS.A4,
    measure: estimateTextMeasure,
  })
  assert.ok(plan.content.lines[0].fontSizeMm > 20.4)
  assert.ok(plan.content.lines[0].fontSizeMm <= 48 * 1.28 + 0.01)
})

test('escala o preço pela região física disponível em cada grid', () => {
  const template = createTestTemplate()
  const product = parseProductLine('Cerveja Heineken Long Neck 300ml 5,99')
  const compact = createPosterLayout({ product, template, format: POSTER_FORMATS.A4X4, measure: estimateTextMeasure })
  const standard = createPosterLayout({ product, template, format: POSTER_FORMATS.A4, measure: estimateTextMeasure })
  const large = createPosterLayout({ product, template, format: POSTER_FORMATS.A3, measure: estimateTextMeasure })
  assert.ok(compact.price.fontSizeMm < standard.price.fontSizeMm)
  assert.ok(standard.price.fontSizeMm < large.price.fontSizeMm)
  ;[compact, standard, large].forEach((plan) => {
    assert.ok(plan.price.width <= 100)
    assert.ok(plan.price.height <= 100)
  })
})

test('calcula geometria física para todos os onze formatos suportados', () => {
  const template = createTestTemplate()
  const product = parseProductLine('Cerveja Heineken Long Neck 300ml 5,99')
  ;['A5', 'A4', 'A3', 'SRA3', 'A4X2_CIMA_BAIXO', 'A4X2_INVERTIDO', 'A4X2_APP', 'A3_APP', 'A4_APP', 'A3_BLACK_FRIDAY', 'A4X4'].forEach((formatId) => {
    const plan = createPosterLayout({ product, template, format: POSTER_FORMATS[formatId], measure: estimateTextMeasure })
    assert.ok(plan.geometry.poster.widthMm > 0, formatId)
    assert.ok(plan.geometry.poster.heightMm > 0, formatId)
    assert.equal(plan.content.box, template.contentBox)
    assert.equal(plan.price.box, template.priceBox)
  })
})

test('mantém somente a lista oficial de formatos de placa', () => {
  assert.deepEqual(Object.keys(POSTER_FORMATS), [
    'A4X4', 'A4X2_CIMA_BAIXO', 'A4X2_INVERTIDO', 'A4X2_APP', 'A4', 'A4_APP', 'A5', 'A3', 'A3_APP', 'A3_BLACK_FRIDAY', 'SRA3',
  ])
  assert.deepEqual(POSTER_FORMATS.A4X2_INVERTIDO.invertedSlots, [0])
  assert.equal(POSTER_FORMATS.A4X2_APP.orientation, 'landscape')
  const blackFriday = POSTER_FORMATS.A3_BLACK_FRIDAY
  assert.deepEqual([blackFriday.widthMm, blackFriday.heightMm, blackFriday.postersPerSheet, blackFriday.orientation], [297, 420, 1, 'portrait'])
  assert.ok(Object.values(POSTER_FORMATS).every((format) => !format.requiresBackground))
  const appA4 = POSTER_FORMATS.A4_APP
  assert.deepEqual([appA4.widthMm, appA4.heightMm, appA4.postersPerSheet], [210, 297, 1])
  assert.equal(appA4.specialLayout, 'app-offer')
  assert.equal(appA4.orientation, 'portrait')
  const appA3 = POSTER_FORMATS.A3_APP
  assert.deepEqual([appA3.widthMm, appA3.heightMm, appA3.postersPerSheet, appA3.columns, appA3.rows], [297, 420, 1, 1, 1])
  assert.equal(appA3.specialLayout, 'app-offer')
  assert.equal(appA3.orientation, 'portrait')
  assert.equal(appA3.backgroundScope, 'sheet')
})


test('SRA3 preserva o formato e a composição A3, alterando somente o papel físico', () => {
  const a3 = POSTER_FORMATS.A3
  const sra3 = POSTER_FORMATS.SRA3
  assert.equal(a3.widthMm, 297)
  assert.equal(a3.heightMm, 420)
  assert.equal(sra3.widthMm, 320)
  assert.equal(sra3.heightMm, 450)
  assert.equal(sra3.postersPerSheet, 1)
  assert.equal(sra3.paper, 'SRA3')
  for (const key of ['columns', 'rows', 'orientation', 'backgroundScope']) assert.equal(sra3[key], a3[key])
  assert.deepEqual(sra3.invertedSlots, a3.invertedSlots)
  const product = parseProductLine('Patinho bovino kg 41,90')
  const template = createTestTemplate()
  const a3Plan = createPosterLayout({ product, template, format: a3, measure: estimateTextMeasure })
  const sra3Plan = createPosterLayout({ product, template, format: sra3, measure: estimateTextMeasure })
  assert.deepEqual(sra3Plan.content.box, a3Plan.content.box)
  assert.deepEqual(sra3Plan.price.box, a3Plan.price.box)
  assert.equal(sra3Plan.geometry.poster.widthMm, 320)
  assert.equal(sra3Plan.geometry.poster.heightMm, 450)
})


test('impressão do fundo é opcional em todos os modelos, inclusive App e Black Friday', () => {
  const dialog = readFileSync(new URL('../components/posters/PosterPrintDialog.jsx', import.meta.url), 'utf8')
  const page = readFileSync(new URL('../pages/CartazesPage.jsx', import.meta.url), 'utf8')
  const css = readFileSync(new URL('../styles/posters.css', import.meta.url), 'utf8')
  const checkbox = dialog.match(/<input\s+type="checkbox"[\s\S]*?\/>/)?.[0]
  assert.ok(checkbox)
  assert.match(checkbox, /checked=\{includeBackground\}/)
  assert.doesNotMatch(checkbox, /disabled/)
  assert.match(dialog, /onPrint\(\{ \.\.\.printConfig, copies, includeBackground \}\)/)
  assert.match(page, /includeBackground: Boolean\(confirmedConfig\.includeBackground\)/)
  assert.match(css, /body\.poster-printing \.poster-sheet-background \{ display: none !important; \}/)
  assert.match(css, /body\.poster-printing\.poster-print-with-background \.poster-sheet-background \{ display: block !important; \}/)
  assert.doesNotMatch(css, /body\.poster-printing \.poster-sheet-app \.poster-sheet-background/)
})
