import assert from 'node:assert/strict'
import test from 'node:test'
import { CARTAZ_LOJA_KEY, getLojaSalva, salvarLoja } from './cartazLoja.js'

// localStorage falso (o Node não tem). Guarda strings, como o de verdade.
function storageFalso(inicial = {}) {
  const mapa = new Map(Object.entries(inicial))
  return {
    getItem: (k) => (mapa.has(k) ? mapa.get(k) : null),
    setItem: (k, v) => mapa.set(k, String(v)),
    removeItem: (k) => mapa.delete(k),
  }
}

test('sem nada salvo → null', () => {
  assert.equal(getLojaSalva(storageFalso()), null)
})

test('salva e lê {codigo, nome}', () => {
  const s = storageFalso()
  salvarLoja({ codigo: 17, nome: 'PRIMOR 01' }, s)
  assert.deepEqual(getLojaSalva(s), { codigo: 17, nome: 'PRIMOR 01' })
  assert.equal(s.getItem(CARTAZ_LOJA_KEY), JSON.stringify({ codigo: 17, nome: 'PRIMOR 01' }))
})

test('conteúdo corrompido não quebra: volta null', () => {
  assert.equal(getLojaSalva(storageFalso({ [CARTAZ_LOJA_KEY]: 'nao-é-json' })), null)
})

test('salvar sem código válido é ignorado (não guarda lixo)', () => {
  const s = storageFalso()
  salvarLoja(null, s)
  salvarLoja({ nome: 'sem codigo' }, s)
  assert.equal(getLojaSalva(s), null)
})
