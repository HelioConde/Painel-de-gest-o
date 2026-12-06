// Detecção proativa de anomalias de venda por setor (estilo "mostra o que você
// não pensou em perguntar"). Entra a saída pura de rollupSetores (venda por
// setor, atual vs mesmo mês do ano anterior) e sai uma lista de setores cujo
// comportamento DESTOA da tendência da rede, com impacto financeiro material.
//
// A chave é o DESVIO vs a rede: um setor que cai junto com a rede inteira não é
// anomalia (é o mercado); anomalia é o setor que cai MUITO mais (ou sobe muito
// mais) do que o resto — isso sim pede investigação. Só faturamento, nunca margem.

const DEFAULTS = {
  limiarDesvioPct: 15, // pontos percentuais de distância da variação da rede
  limiarReais: 5000, // impacto mínimo em R$ (atual - anterior) para não ser ruído
}

function severidade(desvio, impacto) {
  const d = Math.abs(desvio)
  const r = Math.abs(impacto)
  if (d >= 30 || r >= 20000) return 'alta'
  if (d >= 20 || r >= 10000) return 'media'
  return 'baixa'
}

// rollup: saída de rollupSetores ({ rede: { variacao }, setores: [...] }).
export function detectAnomalias(rollup, opts = {}) {
  const { limiarDesvioPct, limiarReais } = { ...DEFAULTS, ...opts }
  const redeVar = rollup?.rede?.variacao
  const base = Number.isFinite(redeVar) ? redeVar : 0

  const anomalias = []
  for (const setor of rollup?.setores ?? []) {
    if (setor.anterior === null || setor.anterior === undefined) continue
    if (!Number.isFinite(setor.variacao)) continue

    const impacto = setor.atual - setor.anterior
    const desvio = setor.variacao - base
    if (Math.abs(impacto) < limiarReais) continue
    if (Math.abs(desvio) < limiarDesvioPct) continue

    anomalias.push({
      escopo: 'setor',
      sector_name: setor.sector_name,
      atual: setor.atual,
      anterior: setor.anterior,
      variacao: setor.variacao,
      impacto,
      desvio,
      direcao: desvio < 0 ? 'queda' : 'alta',
      severidade: severidade(desvio, impacto),
    })
  }

  return anomalias.sort((a, b) => Math.abs(b.impacto) - Math.abs(a.impacto))
}
