import test from 'node:test'
import assert from 'node:assert/strict'
import { pageWindow } from '../src/utils/pager.js'

test('janela da página: início, fim e total de páginas', () => {
  assert.deepEqual(pageWindow(358, 20, 0), { page: 0, pageCount: 18, start: 0, end: 20 })
  assert.deepEqual(pageWindow(358, 20, 17), { page: 17, pageCount: 18, start: 340, end: 358 })
})

test('página fora do intervalo é presa ao limite (ex.: filtro reduziu a lista)', () => {
  assert.equal(pageWindow(30, 20, 9).page, 1)
  assert.equal(pageWindow(30, 20, -3).page, 0)
})

test('lista vazia tem 1 página e janela vazia', () => {
  assert.deepEqual(pageWindow(0, 20, 0), { page: 0, pageCount: 1, start: 0, end: 0 })
})
