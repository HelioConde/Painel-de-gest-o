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
  assert.equal(readLabels({ getItem: () => 'invalid' }).length, 3)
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
