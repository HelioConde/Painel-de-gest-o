// Lógica pura da tela "Ticket médio e fluxo de clientes": agrega
// superus_sales_daily_store por loja em dois meses (atual e anterior) e calcula
// ticket médio (venda ÷ cupons), nº de clientes (cupons) e itens/cupom.
// Sem base anual (dado diário só desde ago/2026) → comparação vs mês anterior.
import { variacaoPercent } from './vendaSetor.js'

function mesDe(salesDate) {
  return String(salesDate ?? '').slice(0, 7)
}

// rows: [{ store_code, sales_date, gross_sales, coupon_count, item_quantity }]
// opts: { mesAtual, mesAnterior } como 'YYYY-MM'
export function rollupTicket(rows, { mesAtual, mesAnterior } = {}) {
  const lojas = new Map()

  for (const row of rows ?? []) {
    const mes = mesDe(row.sales_date)
    const ehAtual = mes === mesAtual
    const ehAnterior = mes === mesAnterior
    if (!ehAtual && !ehAnterior) continue

    let loja = lojas.get(row.store_code)
    if (!loja) {
      loja = {
        store_code: row.store_code,
        venda: 0, clientes: 0, itens: 0,
        vendaAnt: null, clientesAnt: null, itensAnt: null,
      }
      lojas.set(row.store_code, loja)
    }
    const venda = Number(row.gross_sales) || 0
    const cupons = Number(row.coupon_count) || 0
    const itens = Number(row.item_quantity) || 0
    if (ehAtual) {
      loja.venda += venda
      loja.clientes += cupons
      loja.itens += itens
    } else {
      loja.vendaAnt = (loja.vendaAnt ?? 0) + venda
      loja.clientesAnt = (loja.clientesAnt ?? 0) + cupons
      loja.itensAnt = (loja.itensAnt ?? 0) + itens
    }
  }

  const finalizar = (o) => {
    const ticket = o.clientes ? o.venda / o.clientes : null
    const itensCupom = o.clientes ? o.itens / o.clientes : null
    const ticketAnt = o.clientesAnt ? o.vendaAnt / o.clientesAnt : null
    return {
      store_code: o.store_code,
      ticket,
      clientes: o.clientes,
      itensCupom,
      ticketAnt,
      clientesAnt: o.clientesAnt,
      varTicket: variacaoPercent(ticket, ticketAnt),
      varClientes: variacaoPercent(o.clientes, o.clientesAnt),
    }
  }

  const lista = [...lojas.values()]
  const lojasSaida = lista
    .map(finalizar)
    .sort((a, b) => b.clientes - a.clientes || String(a.store_code).localeCompare(String(b.store_code)))

  const red = lista.reduce(
    (acc, o) => ({
      store_code: null,
      venda: acc.venda + o.venda,
      clientes: acc.clientes + o.clientes,
      itens: acc.itens + o.itens,
      vendaAnt: o.vendaAnt != null ? (acc.vendaAnt ?? 0) + o.vendaAnt : acc.vendaAnt,
      clientesAnt: o.clientesAnt != null ? (acc.clientesAnt ?? 0) + o.clientesAnt : acc.clientesAnt,
      itensAnt: o.itensAnt != null ? (acc.itensAnt ?? 0) + o.itensAnt : acc.itensAnt,
    }),
    { venda: 0, clientes: 0, itens: 0, vendaAnt: null, clientesAnt: null, itensAnt: null },
  )

  return { rede: finalizar(red), lojas: lojasSaida }
}
