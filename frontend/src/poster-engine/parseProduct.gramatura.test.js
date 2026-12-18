import assert from 'node:assert/strict'
import test from 'node:test'
import { parseProductLine } from './parseProduct.js'

test('UNIDADE é reconhecida como gramatura', () => {
  const p = parseProductLine('Sandália Havaianas Slim Básica Unidade 29,90')
  assert.equal(p.unit, 'UNIDADE')
  assert.equal(p.price, '29,90')
})

test('faixa de gramatura permanece inteira', () => {
  const p = parseProductLine('Passata de Tomate Saciali Rústica / Especial 520 g / 530 g 14,99')
  assert.equal(p.unit, '520 G / 530 G')
})

test('preço em faixa não é cortado', () => {
  const p = parseProductLine('Flores / Plantas Antúrio Unidade 5,99 a 39,90')
  assert.equal(p.price, '5,99 a 39,90')
})
