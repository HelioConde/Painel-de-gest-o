import assert from 'node:assert/strict'
import test from 'node:test'
import { appendProductLine, formatPriceBR, ordenarPromoPrimeiro, productToLine } from './posterSearch.js'

test('formatPriceBR: número vira preço pt-BR com 2 casas; sem preço vira vazio', () => {
  assert.equal(formatPriceBR(5.99), '5,99')
  assert.equal(formatPriceBR(10.9), '10,90')
  assert.equal(formatPriceBR(0), '')
  assert.equal(formatPriceBR(null), '')
  assert.equal(formatPriceBR(undefined), '')
})

test('productToLine: nome + preço final (promocional já vem resolvido do servidor)', () => {
  assert.equal(
    productToLine({ nome: 'Cerveja Heineken Long Neck 330ml', precoFinal: 5.99 }),
    'Cerveja Heineken Long Neck 330ml 5,99',
  )
})

test('productToLine: produto sem preço cadastrado vira só o nome (sem espaço solto)', () => {
  assert.equal(
    productToLine({ nome: 'Acém Bovino kg', precoFinal: null }),
    'Acém Bovino kg',
  )
})

test('ordenarPromoPrimeiro: promoções primeiro, mantendo a ordem relativa', () => {
  const itens = [
    { nome: 'A', precoPromocional: null },
    { nome: 'B', precoPromocional: 4.5 },
    { nome: 'C', precoPromocional: null },
    { nome: 'D', precoPromocional: 2.0 },
  ]
  assert.deepEqual(ordenarPromoPrimeiro(itens).map((i) => i.nome), ['B', 'D', 'A', 'C'])
  assert.deepEqual(ordenarPromoPrimeiro([]), [])
})

test('appendProductLine: acrescenta numa nova linha, sem linha em branco no começo', () => {
  assert.equal(appendProductLine('', 'Cerveja 5,99'), 'Cerveja 5,99')
  assert.equal(appendProductLine('Pão kg 10,90', 'Cerveja 5,99'), 'Pão kg 10,90\nCerveja 5,99')
  // não deixa linha vazia dupla quando o texto já termina em quebra de linha
  assert.equal(appendProductLine('Pão kg 10,90\n', 'Cerveja 5,99'), 'Pão kg 10,90\nCerveja 5,99')
})
