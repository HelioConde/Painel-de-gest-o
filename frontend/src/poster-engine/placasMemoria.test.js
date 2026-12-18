import assert from 'node:assert/strict'
import test from 'node:test'
import { parseProductLine } from './parseProduct.js'
import { aplicarMemoria, chaveProduto } from './placasMemoria.js'

test('chaveProduto normaliza e tira o preço', () => {
  assert.equal(chaveProduto('Açúcar Mascavo Natural Life 1 kg 7,49'), 'ACUCAR MASCAVO NATURAL LIFE 1 KG')
})

test('produto na memória sai com layout salvo e preço novo', () => {
  // 'ACUCAR MASCAVO NATURAL LIFE 1 KG' está na memória semeada
  const p = parseProductLine('Açúcar Mascavo Natural Life 1 kg 9,99')
  assert.equal(p.description, 'AÇÚCAR MASCAVO')
  assert.equal(p.subdescription, 'NATURAL LIFE')
  assert.equal(p.complement, '')
  assert.equal(p.price, '9,99') // preço da linha, não o salvo
})

test('produto fora da memória retorna null em aplicarMemoria', () => {
  assert.equal(aplicarMemoria('Produto Inexistente Xyz 1 kg 1,00'), null)
})
