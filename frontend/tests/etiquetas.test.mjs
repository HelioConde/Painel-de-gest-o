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
