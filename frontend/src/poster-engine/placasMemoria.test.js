import assert from 'node:assert/strict'
import test from 'node:test'
import { parseProductLine } from './parseProduct.js'
import { aplicarMemoria, chaveProduto, memoriaDivergente } from './placasMemoria.js'

test('chaveProduto normaliza e tira o preço', () => {
  assert.equal(chaveProduto('Açúcar Mascavo Natural Life 1 kg 7,49'), 'ACUCAR MASCAVO NATURAL LIFE 1 KG')
})

test('chaveProduto tira preço com ponto decimal e com R$', () => {
  assert.equal(chaveProduto('Café Pilão 500 g 5.99'), 'CAFE PILAO 500 G')
  assert.equal(chaveProduto('Café Pilão 500 g R$ 5,99'), 'CAFE PILAO 500 G')
})

test('produto na memória sai com layout salvo e preço novo', () => {
  const p = parseProductLine('Açúcar Mascavo Natural Life 1 kg 9,99')
  assert.equal(p.description, 'AÇÚCAR MASCAVO')
  assert.equal(p.subdescription, 'NATURAL LIFE')
  assert.equal(p.complement, '')
  assert.equal(p.price, '9,99') // preço da linha, não o salvo
})

test('produto fora da memória retorna null em aplicarMemoria', () => {
  assert.equal(aplicarMemoria('Produto Inexistente Xyz 1 kg 1,00'), null)
})

test('memoriaDivergente: igual ao salvo = false; ausente ou diferente = true', () => {
  const salvo = { description: 'AÇÚCAR MASCAVO', subdescription: 'NATURAL LIFE', complement: '', unit: '1 KG' }
  assert.equal(memoriaDivergente('ACUCAR MASCAVO NATURAL LIFE 1 KG', salvo), false)
  assert.equal(memoriaDivergente('PRODUTO NOVO XYZ 1 KG', salvo), true)
  assert.equal(memoriaDivergente('ACUCAR MASCAVO NATURAL LIFE 1 KG', { ...salvo, description: 'AÇÚCAR' }), true)
})
