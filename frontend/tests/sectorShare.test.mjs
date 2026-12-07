import test from 'node:test'
import assert from 'node:assert/strict'
import { sectorShares, shareLabel } from '../src/utils/sectorShare.js'

test('sectorShares: divide pelo total dos positivos e usa key ou name', () => {
  const s = sectorShares([
    { key: 'a', current_value: 300 },
    { name: 'B', current_value: 100 },
    { name: 'C', current_value: 0 },
    { name: 'D', current_value: -50 },
    { name: 'E', current_value: null },
  ])
  assert.equal(s.get('a'), 75)
  assert.equal(s.get('B'), 25)
  assert.equal(s.has('C'), false)
  assert.equal(s.has('D'), false)
})

test('sectorShares: total zero ou vazio não gera barra; campo configurável', () => {
  assert.equal(sectorShares([{ name: 'X', current_value: 0 }]).size, 0)
  assert.equal(sectorShares().size, 0)
  assert.equal(sectorShares([{ name: 'X', venda: 10 }], 'venda').get('X'), 100)
})

test('shareLabel: uma casa, vírgula, sem sinal', () => {
  assert.equal(shareLabel(12.345), '12,3%')
  assert.equal(shareLabel(100), '100,0%')
})
