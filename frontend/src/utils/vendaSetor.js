// Lógica pura da tela "Venda por setor": transforma linhas da view
// superus_sales_monthly_sector (dois meses: atual e mesmo mês do ano anterior)
// em setores da rede ordenados por venda, cada um com as lojas por dentro.
// Só faturamento (gross_sales); nunca margem/lucro.

// Setores administrativos/descontinuados que não entram na tela.
export const SETORES_OCULTOS = ['ADM PATRIMONIAL', 'SERVICO', 'PRODUCAO/ACESSORIOS', 'PEIXARIA']

// Normaliza nome de setor para comparação robusta (sem acento/caixa/espaço),
// já que os nomes vêm do Oracle e podem variar.
function normalizar(nome) {
  return String(nome ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toUpperCase()
}

const OCULTOS = new Set(SETORES_OCULTOS.map(normalizar))

// Variação percentual; null quando não há base anterior (evita /0 e Infinity).
export function variacaoPercent(atual, anterior) {
  const a = Number(atual)
  const b = Number(anterior)
  if (!Number.isFinite(b) || b === 0) return null
  return ((a - b) / b) * 100
}

function ordenarPorAtual(a, b) {
  if (b.atual !== a.atual) return b.atual - a.atual
  const chaveA = a.sector_name ?? a.store_code ?? ''
  const chaveB = b.sector_name ?? b.store_code ?? ''
  return String(chaveA).localeCompare(String(chaveB))
}

// Soma um valor do ano anterior mantendo a distinção "sem dado" (null) de
// "vendeu zero" (0): só vira número quando existe ao menos uma linha anterior.
function somarAnterior(atualNull, valor) {
  return (atualNull ?? 0) + valor
}

// rows: [{ store_code, sector_name, month_start, gross_sales }]
// opts: { mesAtual, mesAnterior } (strings 'YYYY-MM-DD' batendo com month_start)
export function rollupSetores(rows, { mesAtual, mesAnterior } = {}) {
  const setores = new Map()

  for (const row of rows ?? []) {
    const nome = row.sector_name
    if (OCULTOS.has(normalizar(nome))) continue
    const ehAtual = row.month_start === mesAtual
    const ehAnterior = row.month_start === mesAnterior
    if (!ehAtual && !ehAnterior) continue

    let setor = setores.get(nome)
    if (!setor) {
      setor = { sector_name: nome, atual: 0, anterior: null, lojas: new Map() }
      setores.set(nome, setor)
    }
    let loja = setor.lojas.get(row.store_code)
    if (!loja) {
      loja = { store_code: row.store_code, atual: 0, anterior: null }
      setor.lojas.set(row.store_code, loja)
    }
    const valor = Number(row.gross_sales) || 0
    if (ehAtual) {
      setor.atual += valor
      loja.atual += valor
    } else {
      setor.anterior = somarAnterior(setor.anterior, valor)
      loja.anterior = somarAnterior(loja.anterior, valor)
    }
  }

  const lista = [...setores.values()]
  const redeAtual = lista.reduce((acc, s) => acc + s.atual, 0)
  const temAnterior = lista.some((s) => s.anterior !== null)
  const redeAnterior = temAnterior ? lista.reduce((acc, s) => acc + (s.anterior ?? 0), 0) : null

  const setoresSaida = lista
    .map((s) => ({
      sector_name: s.sector_name,
      atual: s.atual,
      anterior: s.anterior,
      variacao: variacaoPercent(s.atual, s.anterior),
      participacao: redeAtual ? (s.atual / redeAtual) * 100 : 0,
      lojas: [...s.lojas.values()]
        .map((l) => ({
          store_code: l.store_code,
          atual: l.atual,
          anterior: l.anterior,
          variacao: variacaoPercent(l.atual, l.anterior),
        }))
        .sort(ordenarPorAtual),
    }))
    .sort(ordenarPorAtual)

  return {
    rede: {
      atual: redeAtual,
      anterior: redeAnterior,
      variacao: variacaoPercent(redeAtual, redeAnterior),
    },
    setores: setoresSaida,
  }
}
