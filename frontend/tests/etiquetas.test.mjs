import test from 'node:test'
import assert from 'node:assert/strict'
import { INITIAL_LABELS, labelPrice, labelError, paginateLabels, readLabels } from '../src/utils/etiquetas.js'
import { canAccessRoute } from '../src/auth/permissions.js'
import { splitReportSections } from '../src/utils/navigationSections.js'

test('três produtos únicos das fotos, preços e códigos preservados', () => {
  assert.deepEqual(INITIAL_LABELS.map(x => [x.code, x.price]), [['5403', '7,99'], ['3047', '6,99'], ['3168', '6,99']])
  assert.equal(new Set(INITIAL_LABELS.map(x => x.code)).size, 3)
})
test('valida preços e quantidade; zero não imprime', () => {
  assert.equal(labelPrice('7.99'), '7,99')
  assert.equal(labelPrice('7,9'), '7,90')
  assert.equal(labelPrice('-1'), null)
  assert.equal(labelPrice('7,999'), null)
  assert.ok(labelError({ ...INITIAL_LABELS[0], copies: '1.5' }))
  assert.deepEqual(paginateLabels([{ ...INITIAL_LABELS[0], copies: '0' }]), [])
})
test('12 por A4 e paginação sem perda de cópias', () => {
  const pages = paginateLabels([{ ...INITIAL_LABELS[0], copies: '25' }])
  assert.deepEqual(pages.map(x => x.length), [12, 12, 1])
  assert.equal(new Set(pages.flat().map(x => x.printId)).size, 25)
})
test('cadastro vazio persistido não restaura exemplos', () => {
  assert.deepEqual(readLabels({ getItem: () => '[]' }), [])
  assert.equal(readLabels({ getItem: () => 'invalid' }).length, 0)
})
test('rota mantém acesso dos Cartazes e grupo de navegação', () => {
  for (const role of ['admin', 'gerencia', 'atendimento']) assert.equal(canAccessRoute(role, '/etiquetas'), true)
  assert.equal(canAccessRoute('prevencao', '/etiquetas'), false)
  assert.equal(splitReportSections([{ to: '/etiquetas' }])[0].key, 'tabloide')
})

import { isKgProduct, kgTo100gPrice, productToLabel, upsertKgLabel } from '../src/utils/etiquetas.js'
test('somente produtos KG: unidade explícita ou sufixo separado, sem pacotes', () => {
  assert.equal(isKgProduct({ nome: 'Amendoim Cru kg' }), true)
  assert.equal(isKgProduct({ nome: 'Amendoim Cru', unidade: 'KG' }), true)
  assert.equal(isKgProduct({ nome: 'Arroz 5 kg' }), false)
  assert.equal(isKgProduct({ nome: 'Arroz 5kg' }), false)
  assert.equal(isKgProduct({ nome: 'Produto kg', unidade: 'UN' }), false)
  assert.equal(isKgProduct({ nome: 'Produto 100g' }), false)
})
test('conversão de kg para 100g, arredondamento e preço final', () => {
  assert.equal(kgTo100gPrice(79.9), '7,99')
  assert.equal(kgTo100gPrice('69,90'), '6,99')
  assert.equal(kgTo100gPrice(19.95), '2,00')
  assert.equal(kgTo100gPrice(null), '')
  assert.equal(kgTo100gPrice(-10), '')
  const row = productToLabel({ nome: 'Tempero Alho kg', codigo: 5403, precoFinal: 79.9 }, { nome: 'Loja A' })
  assert.equal(row.name, 'TEMPERO ALHO')
  assert.equal(row.code, '5403')
  assert.equal(row.price, '7,99')
  assert.equal(row.unit, 'A CADA 100G')
  assert.equal(productToLabel({ nome: 'Arroz 5 kg', codigo: 1, precoFinal: 10 }), null)
  const updated = upsertKgLabel(INITIAL_LABELS, row)
  assert.equal(updated.length, 3)
  assert.equal(updated[0].id, INITIAL_LABELS[0].id)
})

import { parseLabelSource, EXAMPLE_LABEL_SOURCE, labelsToSource, productSourceLine } from '../src/utils/etiquetas.js'
test('entrada rápida: exemplo converte somente ao gerar', () => {
  const result = parseLabelSource(EXAMPLE_LABEL_SOURCE)
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.rows.map(x => x.price), ['7,99', '6,99', '6,99'])
  assert.deepEqual(parseLabelSource(labelsToSource(result.rows)).rows.map(x => x.price), ['7,99', '6,99', '6,99'])
  assert.equal(parseLabelSource('1 | Arroz 5 kg | 19,90').errors.length, 1)
  assert.equal(parseLabelSource(EXAMPLE_LABEL_SOURCE + '\n5403 | TEMPERO KG | 10').rows.length, 4)
  assert.equal(productSourceLine({ codigo: 123, nome: 'Amendoim kg', precoFinal: 39.9 }), '123 | Amendoim KG | 39,9')
})

import { cutGeometry, readCutSettings, DEFAULT_CUT, CUT_AREA } from '../src/utils/etiquetaCut.js'
test('preferências padrão: tesoura e cantos arredondados; opções persistíveis', () => {
  assert.deepEqual(readCutSettings({ getItem: () => null }), DEFAULT_CUT)
  assert.deepEqual(readCutSettings({ getItem: () => '{"mode":"guilhotina","rounded":false}' }), { mode: 'guilhotina', rounded: false })
  assert.deepEqual(readCutSettings({ getItem: () => '{"mode":"invalido","rounded":7}' }), DEFAULT_CUT)
})
test('geometria de corte: 12 etiquetas de 90 × 40 mm sem ultrapassar área útil', () => {
  for (const mode of ['tesoura', 'guilhotina', 'nenhum']) {
    const { slots, marks, gap } = cutGeometry(12, mode)
    assert.equal(slots.length, 12)
    assert.equal(gap, mode === 'guilhotina' ? 0 : 4)
    for (const { x, y, width, height } of slots) {
      assert.equal(width, 90); assert.equal(height, 40)
      assert.ok(x >= 0 && x + width <= CUT_AREA.width && y >= 0 && y + height <= CUT_AREA.height)
    }
    assert.equal(slots[1].x - slots[0].x, 90 + gap)
    assert.equal(slots[2].y - slots[0].y, 40 + gap)
    assert.equal(marks.length, mode === 'guilhotina' ? 20 : 0)
  }
  assert.equal(cutGeometry(0, 'guilhotina').marks.length, 0)
  assert.equal(cutGeometry(1, 'guilhotina').marks.length, 8)
  assert.equal(cutGeometry(3, 'tesoura').slots.length, 3)
})

import { addProductToSource, readLabelDraft } from '../src/utils/etiquetas.js'
test('entrada sem limite de 15 produtos: 100 códigos, paginação e inclusão de repetidos', () => {
  let source = ''
  for (let i = 1; i <= 100; i++) {
    const result = addProductToSource(source, { codigo: i, nome: 'Tempero QA kg', precoFinal: 39.9 })
    assert.equal(result.status, 'added')
    source = result.source
  }
  const repeated = addProductToSource(source, { codigo: 16, nome: 'Tempero atualizado kg', precoFinal: 49.9 })
  assert.equal(repeated.status, 'added')
  const parsed = parseLabelSource(repeated.source)
  assert.equal(parsed.errors.length, 0)
  assert.equal(parsed.rows.length, 101)
  assert.equal(parsed.rows[15].price, '3,99')
  assert.equal(parsed.rows[100].price, '4,99')
  assert.deepEqual(paginateLabels(parsed.rows).map(p => p.length), [12,12,12,12,12,12,12,12,5])
  assert.equal(new Set(parsed.rows.map(row => row.id)).size, 101)
  assert.equal(readLabelDraft({ getItem: () => source }), source)
  assert.equal(addProductToSource(source, { codigo: 101, nome: 'Pacote 5 kg', precoFinal: 1 }).source, source)
})

test('mesmo código repetido gera etiquetas independentes e preserva quantidades ao regenerar', () => {
  const item = { codigo: 2501, nome: 'Farinha Mandioca Fina Branca kg', precoFinal: 12.9 }
  let source = ''
  for (let i = 0; i < 15; i++) source = addProductToSource(source, item).source
  const first = parseLabelSource(source)
  assert.equal(first.errors.length, 0)
  assert.equal(first.rows.length, 15)
  assert.ok(first.rows.every(row => row.code === '2501' && row.price === '1,29'))
  assert.deepEqual(paginateLabels(first.rows).map(p => p.length), [12, 3])
  assert.equal(new Set(paginateLabels(first.rows).flat().map(row => row.printId)).size, 15)
  first.rows[1].copies = '3'
  const regenerated = parseLabelSource(source, first.rows)
  assert.deepEqual(regenerated.rows.map(row => row.id), first.rows.map(row => row.id))
  assert.equal(regenerated.rows[1].copies, '3')
  assert.deepEqual(paginateLabels(regenerated.rows).map(p => p.length), [12, 5])
  const restored = parseLabelSource(labelsToSource(regenerated.rows), regenerated.rows)
  assert.equal(restored.rows.length, 15)
  assert.equal(restored.rows[1].copies, '3')
})

import { bakeryCategory, bakerySaleUnit, bakeryProductSourceLine, BAKERY_EXAMPLE, bakeryLabelsToSource } from '../src/utils/etiquetas.js'
test('padaria: classificação automática, KG convertido para 100 g e unidade preservada', () => {
  assert.equal(bakeryCategory('Pão Francês'), 'pao')
  assert.equal(bakeryCategory('Rosca Creme'), 'massa')
  assert.equal(bakeryCategory('Sonho de Creme'), 'doce')
  assert.equal(bakeryCategory('Bolo de Chocolate'), 'bolo')
  assert.equal(bakeryCategory('Pão doce'), 'massa')
  assert.equal(bakeryCategory('Coxinha'), 'salgado')
  assert.equal(bakeryCategory('Cookie'), 'biscoito')
  assert.equal(bakerySaleUnit({ nome: 'Arroz 5 kg' }), '')
  assert.equal(bakerySaleUnit({ nome: 'Sonho', unidade: 'UN' }), 'UN')
  assert.equal(bakerySaleUnit({ nome: 'Sonho' }), '')
  const rows = parseLabelSource(BAKERY_EXAMPLE, [], 'padaria')
  assert.deepEqual(rows.errors, [])
  assert.deepEqual(rows.rows.map(r => [r.code,r.price,r.unit]), [['500','1,09','A CADA 100G'],['1290','3,59','A CADA 100G'],['999001','3,99','UNIDADE']])
  assert.deepEqual(parseLabelSource(bakeryLabelsToSource(rows.rows), rows.rows, 'padaria').rows, rows.rows)
  assert.equal(bakeryProductSourceLine({codigo:500,nome:'Pão Francês kg',precoFinal:10.9}), '500 | Pão Francês KG | 10,9')
  assert.equal(parseLabelSource('500 | Pão Francês KG | 10,90').rows[0].price, '1,09')
})

import { labelSearchResults } from '../src/utils/posterSearch.js'
test('código interno exato e KG no meio do nome: não confundir 3890 com 704', () => {
  const wrong = {codigo:704,nome:'Salgado Quibe Frito KG',precoFinal:25.9,precoPromocional:25.9}
  const correct = {codigo:3890,nome:'SALG QUIBE KG FRITO',precoFinal:31.9}
  const filter = item => Boolean(bakerySaleUnit(item))
  assert.equal(bakerySaleUnit(correct), 'KG')
  assert.equal(isKgProduct(correct), true)
  assert.deepEqual(labelSearchResults([wrong,correct], '3890', filter), [correct])
  assert.deepEqual(labelSearchResults([wrong], '3890', filter), [])
  assert.deepEqual(labelSearchResults([wrong,correct], '704', filter), [wrong])
  assert.equal(labelSearchResults([wrong,correct], 'quibe', filter).length, 2)
  assert.equal(bakeryProductSourceLine(correct), '3890 | SALG QUIBE FRITO KG | 31,9')
  const result = parseLabelSource('3890 | SALG QUIBE KG FRITO | 31,90', [], 'padaria')
  assert.equal(result.errors.length, 0)
  assert.equal(result.rows[0].code, '3890')
  assert.equal(result.rows[0].name, 'SALG QUIBE FRITO')
  assert.equal(result.rows[0].price, '3,19')
  assert.equal(result.rows[0].unit, 'A CADA 100G')
  assert.equal(bakerySaleUnit({nome:'ARROZ 5 KG TIPO 1'}), '')
})

import { migrateBakeryLabel, BAKERY_STORAGE_KEY } from '../src/utils/etiquetas.js'
test('padaria: converte entrada manual e busca uma única vez, migra listas antigas sem perder cópias', () => {
  const item = {codigo:500,nome:'Pão Francês KG',precoFinal:16.9}
  const source = addProductToSource('',item,'padaria').source
  assert.equal(source,'500 | Pão Francês KG | 16,9')
  const result = parseLabelSource(source, [], 'padaria')
  assert.deepEqual(result.errors,[])
  assert.equal(result.rows[0].price,'1,69')
  assert.equal(result.rows[0].unit,'A CADA 100G')
  assert.equal(parseLabelSource(bakeryLabelsToSource(result.rows), result.rows, 'padaria').rows[0].price,'1,69')
  assert.equal(parseLabelSource('500 Pão Francês kg 16,90', [], 'padaria').rows[0].price,'1,69')
  const legacy = {...result.rows[0],price:'16,90',unit:'POR KG',kgPrice:'',copies:'3'}
  const migrated = readLabels({getItem:()=>JSON.stringify([legacy])},BAKERY_STORAGE_KEY)[0]
  assert.equal(migrated.price,'1,69')
  assert.equal(migrated.copies,'3')
  assert.deepEqual(migrateBakeryLabel(migrated),migrated)
  assert.equal(parseLabelSource(bakeryLabelsToSource([legacy]),[migrated],'padaria').rows[0].price,'1,69')
  assert.equal(parseLabelSource('123 | SONHO UN | 3,99', [], 'padaria').rows[0].price,'3,99')
  assert.equal(parseLabelSource('123 | BOLO BANDEJA | 25,90', [], 'padaria').rows[0].price,'25,90')
  assert.equal(parseLabelSource('123 | BISCOITO PACOTE | 8,90', [], 'padaria').rows[0].price,'8,90')
})
