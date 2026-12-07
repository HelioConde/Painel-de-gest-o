import test from 'node:test'
import assert from 'node:assert/strict'
import { followUpSummary, linkPlansToAlerts, occurrencePlanHref } from '../src/utils/lossOccurrences.js'

const alerts = [
  { type: 'yoy', severity: 'alta', store_code: '33', store_name: 'Loja 05', loss_value: 900, message: 'Perda subiu 40%' },
  { type: 'meta', severity: 'media', store_code: '307', store_name: 'Loja 01', sector: 'Padaria', loss_value: 500 },
  { type: 'meta', severity: 'media', store_code: '212', store_name: 'Loja 02', sector: 'HORTIFRUTI', loss_value: 300 },
]
const plan = (o) => ({ department: 'PERDAS', status: 'PENDENTE', sector: '', created_at: '2026-12-02T10:00:00Z', ...o })

test('linkPlansToAlerts: vincula por loja (com zero à esquerda) e setor sem caixa', () => {
  const plans = [
    plan({ id: 1, store_code: '033' }),
    plan({ id: 2, store_code: '307', sector: 'PADARIA', status: 'EM_ANDAMENTO' }),
  ]
  const out = linkPlansToAlerts(alerts, plans, { since: '2026-12-01', today: '2026-12-06' })
  assert.equal(out[0].plan.id, 1)
  assert.equal(out[1].plan.id, 2)
  assert.equal(out[1].followUp, 'EM_ANDAMENTO')
  assert.equal(out[2].plan, null)
  assert.equal(out[2].followUp, 'SEM_PLANO')
})

test('linkPlansToAlerts: ignora cancelado, outro departamento e plano anterior à competência', () => {
  const plans = [
    plan({ id: 1, store_code: '033', status: 'CANCELADO' }),
    plan({ id: 2, store_code: '033', department: 'VENDAS' }),
    plan({ id: 3, store_code: '033', created_at: '2026-11-20T10:00:00Z' }),
  ]
  const out = linkPlansToAlerts(alerts, plans, { since: '2026-12-01', today: '2026-12-06' })
  assert.equal(out[0].plan, null)
})

test('linkPlansToAlerts: usa o plano mais recente e marca vencido', () => {
  const plans = [
    plan({ id: 1, store_code: '033', created_at: '2026-12-02T10:00:00Z' }),
    plan({ id: 2, store_code: '033', created_at: '2026-12-04T10:00:00Z', due_date: '2026-12-05' }),
  ]
  const [first] = linkPlansToAlerts(alerts, plans, { since: '2026-12-01', today: '2026-12-06' })
  assert.equal(first.plan.id, 2)
  assert.equal(first.followUp, 'VENCIDO')
})

test('followUpSummary: conta estados e cobertura', () => {
  const s = followUpSummary([{ followUp: 'SEM_PLANO' }, { followUp: 'PENDENTE' }, { followUp: 'VENCIDO' }, { followUp: 'CONCLUIDO' }])
  assert.equal(s.total, 4)
  assert.equal(s.covered, 3)
  assert.equal(s.coverage, 0.75)
  assert.equal(followUpSummary([]).coverage, null)
})

test('occurrencePlanHref: pré-preenche PERDAS, loja com 3 dígitos, setor e valor', () => {
  const sp = new URLSearchParams(occurrencePlanHref(alerts[1], '01/12 a 05/12').split('?')[1])
  assert.equal(sp.get('department'), 'PERDAS')
  assert.equal(sp.get('store_code'), '307')
  assert.equal(sp.get('sector'), 'Padaria')
  assert.match(sp.get('title'), /Setor acima da meta de perda: Padaria · Loja 307/)
  assert.equal(sp.get('baseline_value'), '500')
  const noisy = new URLSearchParams(occurrencePlanHref({ ...alerts[0], loss_value: 14533.019999999991 }).split('?')[1])
  assert.equal(noisy.get('baseline_value'), '14533.02')
  const store = new URLSearchParams(occurrencePlanHref(alerts[0]).split('?')[1])
  assert.equal(store.get('store_code'), '033')
  assert.equal(store.has('sector'), false)
})
