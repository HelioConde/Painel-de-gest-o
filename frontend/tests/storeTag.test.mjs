import test from 'node:test'
import assert from 'node:assert/strict'
import { storeTag } from '../src/utils/losses.js'

test('storeTag: "sequência · código", com zero à esquerda e fallback', () => {
  assert.equal(storeTag('307'), '01 · 307')
  assert.equal(storeTag('33'), '05 · 033')
  assert.equal(storeTag(18), '06 · 018')
  assert.equal(storeTag('999'), 'Loja 999')
})
