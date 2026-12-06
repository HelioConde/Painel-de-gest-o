import { test } from 'node:test'
import assert from 'node:assert/strict'
import { detectAnomalias } from '../src/utils/anomalias.js'

// Setor caindo MUITO mais que a rede, com impacto material -> anomalia de queda.
test('sinaliza setor com desvio e impacto materiais como anomalia', () => {
  const rollup = {
    rede: { variacao: 0 },
    setores: [
      { sector_name: 'ACOUGUE', atual: 50000, anterior: 80000, variacao: -37.5 },
      { sector_name: 'MERCEARIA', atual: 100000, anterior: 99000, variacao: 1.01 },
    ],
  }
  const anomalias = detectAnomalias(rollup)
  assert.equal(anomalias.length, 1)
  assert.equal(anomalias[0].sector_name, 'ACOUGUE')
  assert.equal(anomalias[0].direcao, 'queda')
  assert.equal(anomalias[0].impacto, -30000)
  assert.equal(anomalias[0].severidade, 'alta')
})

// Setor que cai junto com a rede (desvio pequeno) NÃO é anomalia, mesmo com
// impacto grande em R$ — o movimento é explicado pela tendência geral.
test('ignora setor que acompanha a tendência da rede', () => {
  const rollup = {
    rede: { variacao: -20 },
    setores: [{ sector_name: 'FLV', atual: 78000, anterior: 100000, variacao: -22 }],
  }
  assert.deepEqual(detectAnomalias(rollup), [])
})

// Sem base anterior (anterior null) ou variação não-finita -> fora.
test('pula setores sem base de comparação', () => {
  const rollup = {
    rede: { variacao: 0 },
    setores: [
      { sector_name: 'NOVO', atual: 40000, anterior: null, variacao: null },
      { sector_name: 'PADARIA', atual: 40000, anterior: 10000, variacao: 300 },
    ],
  }
  const anomalias = detectAnomalias(rollup)
  assert.equal(anomalias.length, 1)
  assert.equal(anomalias[0].sector_name, 'PADARIA')
  assert.equal(anomalias[0].direcao, 'alta')
})

// Ordena por impacto absoluto (maior primeiro).
test('ordena anomalias por impacto absoluto', () => {
  const rollup = {
    rede: { variacao: 0 },
    setores: [
      { sector_name: 'A', atual: 20000, anterior: 30000, variacao: -33.3 },
      { sector_name: 'B', atual: 10000, anterior: 60000, variacao: -83.3 },
    ],
  }
  const anomalias = detectAnomalias(rollup)
  assert.deepEqual(anomalias.map((a) => a.sector_name), ['B', 'A'])
})

// Rede sem baseline (variacao null) usa 0 como referência.
test('trata rede sem variação como base zero', () => {
  const rollup = {
    rede: { variacao: null },
    setores: [{ sector_name: 'BAZAR', atual: 5000, anterior: 25000, variacao: -80 }],
  }
  const anomalias = detectAnomalias(rollup)
  assert.equal(anomalias.length, 1)
  assert.equal(anomalias[0].desvio, -80)
})
