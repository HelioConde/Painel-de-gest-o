import test from 'node:test'
import assert from 'node:assert/strict'
import { rollupTicket } from '../src/utils/ticketMedio.js'

const MES_A = '2026-11'
const MES_B = '2026-10'

const rows = [
  { store_code: '033', sales_date: '2026-11-05', gross_sales: 1000, coupon_count: 10, item_quantity: 70 },
  { store_code: '033', sales_date: '2026-11-06', gross_sales: 1200, coupon_count: 10, item_quantity: 80 },
  { store_code: '033', sales_date: '2026-10-05', gross_sales: 900, coupon_count: 10, item_quantity: 60 },
  { store_code: '018', sales_date: '2026-11-10', gross_sales: 500, coupon_count: 10, item_quantity: 30 },
  // linha de mês fora do intervalo deve ser ignorada
  { store_code: '018', sales_date: '2026-09-10', gross_sales: 9999, coupon_count: 999, item_quantity: 999 },
]

test('rollupTicket: ticket, clientes, variações e ordenação', () => {
  const r = rollupTicket(rows, { mesAtual: MES_A, mesAnterior: MES_B })

  // ordenado por clientes desc: 033 (20) antes de 018 (10)
  assert.deepEqual(r.lojas.map((l) => l.store_code), ['033', '018'])

  const l033 = r.lojas[0]
  assert.equal(l033.ticket, 110) // 2200 / 20
  assert.equal(l033.clientes, 20)
  assert.equal(l033.ticketAnt, 90) // 900 / 10
  assert.equal(l033.clientesAnt, 10)
  assert.ok(Math.abs(l033.varTicket - ((110 - 90) / 90) * 100) < 1e-9)
  assert.equal(l033.varClientes, 100)
  assert.ok(Math.abs(l033.itensCupom - 150 / 20) < 1e-9)

  const l018 = r.lojas[1]
  assert.equal(l018.ticket, 50)
  assert.equal(l018.ticketAnt, null) // sem mês anterior
  assert.equal(l018.clientesAnt, null)
  assert.equal(l018.varTicket, null)
  assert.equal(l018.varClientes, null)

  assert.equal(r.rede.ticket, 90) // 2700 / 30
  assert.equal(r.rede.clientes, 30)
  assert.equal(r.rede.ticketAnt, 90) // 900 / 10
})

test('rollupTicket: clientes 0 → ticket null (sem divisão por zero)', () => {
  const r = rollupTicket(
    [{ store_code: '1', sales_date: '2026-11-01', gross_sales: 0, coupon_count: 0, item_quantity: 0 }],
    { mesAtual: MES_A, mesAnterior: MES_B },
  )
  assert.equal(r.lojas[0].ticket, null)
  assert.equal(r.rede.ticket, null)
})
