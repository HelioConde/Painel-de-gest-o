import test from 'node:test'
import assert from 'node:assert/strict'
import { planoAcaoHref } from '../src/utils/planoAcaoLink.js'

test('planoAcaoHref: monta query com os campos do prefill e codifica', () => {
  const href = planoAcaoHref({
    department: 'VENDAS', store_code: '307', sector: 'ACOUGUE',
    title: 'Avaliar ruptura: FILEZINHO LEVO', baseline_value: 14519.43,
  })
  assert.ok(href.startsWith('/planos-acao?'))
  const sp = new URLSearchParams(href.split('?')[1])
  assert.equal(sp.get('department'), 'VENDAS')
  assert.equal(sp.get('store_code'), '307')
  assert.equal(sp.get('sector'), 'ACOUGUE')
  assert.equal(sp.get('title'), 'Avaliar ruptura: FILEZINHO LEVO')
  assert.equal(sp.get('baseline_value'), '14519.43')
})

test('planoAcaoHref: omite vazios e número inválido, trunca título longo', () => {
  const href = planoAcaoHref({
    store_code: '033', sector: '', title: 'x'.repeat(300), baseline_value: 'abc',
  })
  const sp = new URLSearchParams(href.split('?')[1])
  assert.equal(sp.has('sector'), false)
  assert.equal(sp.has('baseline_value'), false)
  assert.equal(sp.get('title').length, 180)
})

test('planoAcaoHref: sem campos retorna rota base', () => {
  assert.equal(planoAcaoHref({}), '/planos-acao')
})
