import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  getRealtimeStoreRows,
  getRealtimeNetwork,
  attainedPercent,
  getRealtimeUpdatedAt,
  localIsoDate,
  isSnapshotFromToday,
} from '../src/utils/realtime.js'

const snap = {
  updated_at: '2026-12-02T10:05:00Z',
  details: {
    network: {
      current_value: 662.58, previous_value: 6000,
      difference_value: -5337.42, variation_percent: -88.96,
    },
    stores: [
      {
        store_code: '033', store_name: 'PRIMOR 05',
        current_value: 361.86, previous_value: 1000,
        difference_value: -638.14, variation_percent: -63.8,
        sectors: [{ name: 'ACOUGUE', current_value: 361.86, previous_value: 1000 }],
      },
      {
        store_code: '212', store_name: 'PRIMOR 02',
        current_value: 300.72, previous_value: 1000,
        difference_value: -699.28, variation_percent: -69.9,
        sectors: [],
      },
    ],
  },
}

test('ordena as lojas na ordem canônica e calcula % atingido', () => {
  const rows = getRealtimeStoreRows(snap)
  assert.equal(rows[0].store_code, '212') // 212 vem antes de 033 na ordem canônica
  assert.equal(rows[1].store_code, '033')
  assert.equal(rows[0].attained_percent, 30.1) // 300.72/1000*100
  assert.deepEqual(rows[1].sectors[0].name, 'ACOUGUE')
})

test('rede e updated_at', () => {
  assert.equal(getRealtimeNetwork(snap).current_value, 662.58)
  assert.equal(getRealtimeUpdatedAt(snap), '2026-12-02T10:05:00Z')
})

test('snapshot nulo não quebra', () => {
  assert.deepEqual(getRealtimeStoreRows(null), [])
  assert.equal(getRealtimeNetwork(null), null)
})

test('attainedPercent com anterior zero', () => {
  assert.equal(attainedPercent(100, 0), null)
  assert.equal(attainedPercent(300.72, 1000), 30.1)
})

test('localIsoDate formata data local como YYYY-MM-DD', () => {
  // mês 11 = dezembro (0-indexado); dia local, sem conversão para UTC
  assert.equal(localIsoDate(new Date(2026, 11, 2)), '2026-12-02')
  assert.equal(localIsoDate(new Date(2026, 0, 5)), '2026-01-05')
})

test('isSnapshotFromToday: true só quando current_end é o dia local', () => {
  assert.equal(isSnapshotFromToday({ current_end: '2026-12-02' }, '2026-12-02'), true)
  // dado de ontem (ex.: antes da 1ª sincronização das 06:00) não é de hoje
  assert.equal(isSnapshotFromToday({ current_end: '2026-12-01' }, '2026-12-02'), false)
  assert.equal(isSnapshotFromToday(null, '2026-12-02'), false)
  assert.equal(isSnapshotFromToday({ current_end: null }, '2026-12-02'), false)
})
