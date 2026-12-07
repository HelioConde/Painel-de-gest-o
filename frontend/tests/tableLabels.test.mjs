import test from 'node:test'
import assert from 'node:assert/strict'
import { labelTable } from '../src/utils/tableLabels.js'

const cell = (text = '', colSpan = 1) => ({ textContent: text, colSpan, dataset: {} })

test('labelTable: rótulo do thead por coluna, respeitando colspan', () => {
  const heads = [cell(' Produto '), cell('Setor'), cell('Venda')]
  const normal = [cell(), cell(), cell()]
  const merged = [cell('', 2), cell()]
  const table = { tHead: { rows: [{ cells: heads }] }, tBodies: [{ rows: [{ cells: normal }, { cells: merged }] }] }
  labelTable(table)
  assert.deepEqual(normal.map((c) => c.dataset.label), ['Produto', 'Setor', 'Venda'])
  assert.equal(merged[0].dataset.label, undefined)
  assert.equal(merged[1].dataset.label, 'Venda')
})

test('labelTable: sem thead não faz nada', () => {
  const row = [cell()]
  labelTable({ tHead: null, tBodies: [{ rows: [{ cells: row }] }] })
  assert.equal(row[0].dataset.label, undefined)
})
