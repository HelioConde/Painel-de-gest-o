import assert from 'node:assert/strict'
import test from 'node:test'
import { setPlacasDicionario } from './parseProduct.js'
import { derivarCorrecoes } from './placasAprendizado.js'

test('correção ensina tipo e marca novos', () => {
  setPlacasDicionario(null)
  const r = derivarCorrecoes('Açúcar Mascavo Natural Life 1 kg 7,49',
    { description: 'AÇÚCAR MASCAVO', subdescription: 'NATURAL LIFE', complement: '', unit: '1 KG' })
  assert.deepEqual(r.tipos, [{ chave: 'ACUCAR MASCAVO', exibicao: 'AÇÚCAR MASCAVO' }])
  assert.deepEqual(r.marcas, [{ chave: 'NATURAL LIFE', exibicao: 'NATURAL LIFE' }])
  assert.equal(r.memoria.chave, 'ACUCAR MASCAVO NATURAL LIFE 1 KG')
})

test('sem mudança real não ensina nada', () => {
  setPlacasDicionario(null)
  const r = derivarCorrecoes('Café Pilão 500 g 9,99',
    { description: 'CAFÉ', subdescription: 'PILÃO', complement: '', unit: '500 G' })
  assert.equal(r.tipos.length, 0)
  assert.equal(r.marcas.length, 0)
})
