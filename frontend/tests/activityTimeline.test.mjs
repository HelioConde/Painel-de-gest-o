import test from 'node:test'
import assert from 'node:assert/strict'
import { buildActivityTimeline, groupByDay } from '../src/utils/activityTimeline.js'

const syncs = [
  { id: 1, sync_type: 'LOSSES', status: 'SUCCESS', started_at: '2026-12-05T10:00:00Z', finished_at: '2026-12-05T10:04:00Z', period_start: '2026-12-01', period_end: '2026-12-05' },
  { id: 2, sync_type: 'SALES', status: 'FAILED', started_at: '2026-12-06T08:00:00Z', finished_at: '2026-12-06T08:00:20Z', message: 'timeout' },
  { id: 3, status: 'RUNNING', started_at: '2026-12-06T09:00:00Z' },
  { id: 4, status: 'SUCCESS', started_at: 'lixo' },
]
const plans = [
  { id: 'a', title: 'Reduzir quebra', store_code: '120', sector: 'PADARIA', department: 'PERDAS', status: 'CONCLUIDO', created_at: '2026-12-04T12:00:00Z', updated_at: '2026-12-06T07:00:00Z' },
  { id: 'b', title: 'Revisar validade', store_code: '307', department: 'PERDAS', status: 'PENDENTE', created_at: '2026-12-05T12:00:00Z', updated_at: '2026-12-05T12:00:01Z' },
]

test('buildActivityTimeline: une fontes, ordena do mais recente e descarta data inválida', () => {
  const events = buildActivityTimeline({ syncs, plans })
  assert.deepEqual(events.map((e) => e.id), [
    'sync-3', 'sync-2', 'plan-a-updated', 'plan-b-created', 'sync-1', 'plan-a-created',
  ])
})

test('buildActivityTimeline: tom e texto por situação', () => {
  const now = new Date('2026-12-06T09:20:00Z')
  const byId = Object.fromEntries(buildActivityTimeline({ syncs, plans }, { now }).map((e) => [e.id, e]))
  assert.equal(byId['sync-2'].tone, 'alert')
  assert.match(byId['sync-2'].detail, /timeout/)
  assert.equal(byId['sync-3'].tone, 'neutral')
  assert.match(byId['sync-3'].title, /em andamento/)
  assert.equal(byId['sync-1'].tone, 'ok')
  assert.match(byId['sync-1'].detail, /4 min/)
  assert.match(byId['sync-1'].detail, /Período 01\/12\/2026 a 05\/12\/2026/)
  assert.equal(byId['plan-a-updated'].tone, 'done')
  assert.match(byId['plan-a-updated'].title, /concluído/)
  assert.equal(byId['plan-b-updated'], undefined) // updated_at da criação não vira evento
})

test('buildActivityTimeline: respeita limite e entradas vazias', () => {
  assert.equal(buildActivityTimeline({ syncs, plans }, { limit: 2 }).length, 2)
  assert.deepEqual(buildActivityTimeline(), [])
})

test('groupByDay: Hoje, Ontem e data', () => {
  const now = new Date('2026-12-06T15:00:00')
  const events = [
    { at: new Date('2026-12-06T10:00:00') },
    { at: new Date('2026-12-06T09:00:00') },
    { at: new Date('2026-12-05T10:00:00') },
    { at: new Date('2026-12-03T10:00:00') },
  ]
  const groups = groupByDay(events, now)
  assert.deepEqual(groups.map((g) => [g.label, g.events.length]).slice(0, 2), [['Hoje', 2], ['Ontem', 1]])
  assert.equal(groups.length, 3)
  assert.match(groups[2].label, /03\/12/)
})

test('buildActivityTimeline: RUNNING antigo vira "sem conclusão registrada" (alerta)', () => {
  const stuck = [{ id: 9, sync_type: 'VENDAS', status: 'RUNNING', started_at: '2026-12-04T05:00:00Z' }]
  const [event] = buildActivityTimeline({ syncs: stuck }, { now: new Date('2026-12-06T09:00:00Z') })
  assert.equal(event.tone, 'alert')
  assert.match(event.title, /sem conclusão registrada/)
  assert.match(event.detail, /conferir o worker/)
})
