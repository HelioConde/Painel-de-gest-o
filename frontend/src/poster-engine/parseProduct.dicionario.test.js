import assert from 'node:assert/strict'
import test from 'node:test'
import { parseProductLine, setPlacasDicionario } from './parseProduct.js'

// ignorarMemoria: true isola o caminho do DICIONÁRIO (senão a memória semeada,
// cujas chaves coincidem com estes produtos, venceria antes e não testaria nada).
const OPTS = { ignorarMemoria: true }

test('marca conhecida vira subdescrição; resto é complemento', () => {
  setPlacasDicionario({ tipos: ['ACUCAR MASCAVO'], marcas: ['NATURAL LIFE'] })
  const p = parseProductLine('Açúcar Mascavo Natural Life 1 kg 7,49', 0, OPTS)
  assert.equal(p.description, 'AÇÚCAR MASCAVO')
  assert.equal(p.subdescription, 'NATURAL LIFE')
  assert.equal(p.complement, '')
  setPlacasDicionario(null)
})

test('sem marca conhecida: subdescrição vazia, resto no complemento', () => {
  setPlacasDicionario({ tipos: [], marcas: [] })
  const p = parseProductLine('Açafrão Puro Natural KG 59,90', 0, OPTS)
  assert.equal(p.description, 'AÇAFRÃO')
  assert.equal(p.subdescription, '')
  assert.equal(p.complement, 'PURO NATURAL')
  setPlacasDicionario(null)
})

test('tipo composto é respeitado', () => {
  setPlacasDicionario({ tipos: ['BARRA DE CEREAL'], marcas: ['NUTRY'] })
  const p = parseProductLine('Barra de Cereal Nutry 22 g 1,89', 0, OPTS)
  assert.equal(p.description, 'BARRA DE CEREAL')
  assert.equal(p.subdescription, 'NUTRY')
  setPlacasDicionario(null)
})

test('conector no complemento não é puxado pra subdescrição em modo dicionário', () => {
  setPlacasDicionario({ tipos: ['AGUA MINERAL'], marcas: ['CRYSTAL'] })
  const p = parseProductLine('Água Mineral Crystal Com Gás 500 ml 1,49', 0, OPTS)
  assert.equal(p.description, 'ÁGUA MINERAL')
  assert.equal(p.subdescription, 'CRYSTAL')
  assert.equal(p.complement, 'COM GÁS')
  setPlacasDicionario(null)
})

test('sem dicionário registrado mantém o comportamento antigo (1 palavra na subdescrição)', () => {
  setPlacasDicionario(null)
  const p = parseProductLine('Cerveja Heineken Long Neck 300ml 5,99')
  assert.equal(p.description, 'CERVEJA')
  assert.equal(p.subdescription, 'HEINEKEN')
  assert.equal(p.complement, 'LONG NECK')
})
