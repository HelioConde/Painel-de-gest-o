
import { BarChart3, PackageSearch, RefreshCw, Search, TrendingDown, TrendingUp } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import useAsyncData from '../hooks/useAsyncData'
import { EmptyState, LoadingState } from '../components/States'
import DataStatusBanner from '../components/DataStatusBanner'
import { Pager, usePager } from '../components/Pager'
import { money, percent, periodLabel, shortIsoDate } from '../utils/formatters'
import { LOSS_STORE_ORDER, storeTag } from '../utils/losses'
import {
  getAvailableDailyRange,
  getDailySector,
  getDailyStore,
  getMonthlyProduct,
} from '../services/liveSales'
import '../styles/management-intelligence.css'
import '../styles/operational-insights.css'

const pctBr = (n, digits) => `${n.toLocaleString('pt-BR', { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`

const STORES = LOSS_STORE_ORDER.map((code) => [code, storeTag(code)])
const INT = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })
const QTD = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 })

// --- helpers de data (ISO 'YYYY-MM-DD', sem fuso) ------------------------------
function isoOf(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}
function addDaysIso(iso, days) {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(y, m - 1, d + days)
  return isoOf(dt)
}
function firstOfMonthIso(iso) { return `${iso.slice(0, 7)}-01` }
function daysInclusive(start, end) {
  const [ys, ms, ds] = start.split('-').map(Number)
  const [ye, me, de] = end.split('-').map(Number)
  const diff = (Date.UTC(ye, me - 1, de) - Date.UTC(ys, ms - 1, ds)) / 86400000
  return Math.max(1, Math.round(diff) + 1)
}

function sum(rows, key) { return rows.reduce((acc, row) => acc + (Number(row[key]) || 0), 0) }
function variation(cur, prev) {
  if (!prev) return null
  return ((cur - prev) / prev) * 100
}

// Custo provavelmente errado no cadastro: "lucro" negativo maior que a própria
// venda (custo > 2× a venda, margem < -100%). Não marca promoção/perda normal.
function isCostSuspect(p) {
  return p.fat > 0 ? p.lucro < -p.fat : p.lucro < -100
}

function VarBadge({ value }) {
  if (value === null || value === undefined) return <span className="manager-pill">sem base</span>
  const up = value >= 0
  return (
    <span className={up ? 'manager-positive' : 'manager-negative'} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      {up ? <TrendingUp size={14} /> : <TrendingDown size={14} />}{percent(value)}
    </span>
  )
}

export default function ConsultorVendasPage() {
  const [selected, setSelected] = useState([]) // [] = rede inteira
  const [start, setStart] = useState(() => firstOfMonthIso(isoOf(new Date())))
  const [end, setEnd] = useState(() => isoOf(new Date()))
  const [term, setTerm] = useState('')

  // intervalo disponível (para limites dos campos e mensagem de origem)
  const rangeState = useAsyncData(() => getAvailableDailyRange(), [])
  const available = rangeState.data

  // se o intervalo padrão cair fora do que existe, ancora no último dia disponível
  useEffect(() => {
    if (available?.max && end > available.max) {
      setEnd(available.max)
      setStart(firstOfMonthIso(available.max))
    }
  }, [available]) // eslint-disable-line react-hooks/exhaustive-deps

  const storesKey = selected.slice().sort().join(',')
  const { data, loading, error, refreshing, refresh } = useAsyncData(async () => {
    const stores = selected.length ? selected : null
    const length = daysInclusive(start, end)
    const prevEnd = addDaysIso(start, -1)
    const prevStart = addDaysIso(prevEnd, -(length - 1))
    const [daily, prevDaily, sector, product] = await Promise.all([
      getDailyStore({ stores, start, end }),
      getDailyStore({ stores, start: prevStart, end: prevEnd }),
      getDailySector({ stores, start, end }),
      getMonthlyProduct({ stores, monthStart: firstOfMonthIso(start), monthEnd: firstOfMonthIso(end) }),
    ])
    return { daily, prevDaily, sector, product, prevStart, prevEnd }
  }, [storesKey, start, end])

  const totals = useMemo(() => {
    if (!data) return null
    const fat = sum(data.daily, 'gross_sales')
    const lucro = sum(data.daily, 'gross_profit')
    const cupons = sum(data.daily, 'coupon_count')
    const itens = sum(data.daily, 'item_quantity')
    const pFat = sum(data.prevDaily, 'gross_sales')
    const pLucro = sum(data.prevDaily, 'gross_profit')
    const pCupons = sum(data.prevDaily, 'coupon_count')
    return {
      fat, lucro, cupons, itens,
      margem: fat ? (lucro / fat) * 100 : null,
      ticket: cupons ? fat / cupons : null,
      pMargem: pFat ? (pLucro / pFat) * 100 : null,
      pTicket: pCupons ? pFat / pCupons : null,
      varFat: variation(fat, pFat),
      varLucro: variation(lucro, pLucro),
      varCupons: variation(cupons, pCupons),
    }
  }, [data])

  // série diária (soma por dia entre as lojas filtradas) para o gráfico
  const series = useMemo(() => {
    if (!data) return []
    const byDay = new Map()
    for (const row of data.daily) {
      byDay.set(row.sales_date, (byDay.get(row.sales_date) || 0) + (Number(row.gross_sales) || 0))
    }
    return [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, value]) => ({ date, value }))
  }, [data])

  const sectorRows = useMemo(() => {
    if (!data) return []
    const byCode = new Map()
    for (const row of data.sector) {
      const key = row.sector_code
      const acc = byCode.get(key) || { code: key, name: (row.sector_name || '').trim() || `Setor ${key}`, fat: 0, lucro: 0, itens: 0 }
      acc.fat += Number(row.gross_sales) || 0
      acc.lucro += Number(row.gross_profit) || 0
      acc.itens += Number(row.item_quantity) || 0
      byCode.set(key, acc)
    }
    const totalFat = sum(data.daily, 'gross_sales')
    return [...byCode.values()]
      .map((s) => ({ ...s, margem: s.fat ? (s.lucro / s.fat) * 100 : null, share: totalFat ? (s.fat / totalFat) * 100 : 0 }))
      .sort((a, b) => b.fat - a.fat)
  }, [data])

  const productRows = useMemo(() => {
    if (!data) return []
    const byCode = new Map()
    for (const row of data.product) {
      const key = row.product_code
      const acc = byCode.get(key) || {
        code: key, name: (row.product_name || '').trim() || `Produto ${key}`,
        sector: (row.sector_name || '').trim(), fat: 0, lucro: 0, qtd: 0, promoQtd: 0, promoFat: 0,
      }
      acc.fat += Number(row.gross_sales) || 0
      acc.lucro += Number(row.gross_profit) || 0
      acc.qtd += Number(row.quantity) || 0
      acc.promoQtd += Number(row.promo_quantity) || 0
      acc.promoFat += Number(row.promo_sales) || 0
      byCode.set(key, acc)
    }
    return [...byCode.values()]
      .map((p) => ({ ...p, margem: p.fat ? (p.lucro / p.fat) * 100 : null }))
      .sort((a, b) => b.fat - a.fat)
  }, [data])

  // produtos com custo suspeito e a margem da competência ignorando-os
  const suspects = useMemo(
    () => productRows.filter(isCostSuspect).sort((a, b) => a.lucro - b.lucro),
    [productRows],
  )
  const adjusted = useMemo(() => {
    if (!suspects.length) return null
    const keep = productRows.filter((p) => !isCostSuspect(p))
    const fat = sum(keep, 'fat')
    const lucro = sum(keep, 'lucro')
    return { fat, lucro, margem: fat ? (lucro / fat) * 100 : null }
  }, [productRows, suspects])

  const filteredProducts = useMemo(() => {
    const needle = term.trim().toLowerCase()
    return needle ? productRows.filter((p) => p.name.toLowerCase().includes(needle)) : productRows
  }, [productRows, term])
  const productPager = usePager(filteredProducts.length, 20, [selected.join(','), start, end, term].join('|'))

  const maxBar = series.reduce((acc, point) => Math.max(acc, point.value), 0)

  function toggleStore(code) {
    setSelected((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]))
  }

  return (
    <div className="page page-tight manager-page page-view-enter">
      <header className="manager-header">
        <div>
          <span className="manager-eyebrow"><BarChart3 size={17} /> ANÁLISE COMERCIAL <b className="feature-new-badge">NOVO</b></span>
          <h1>Consultor de vendas</h1>
          <p>Vendas, lucro e margem ao vivo do Oracle — por loja, setor e produto, com comparação de períodos e intervalo livre.</p>
        </div>
        <button type="button" className="manager-refresh" disabled={refreshing} onClick={refresh}><RefreshCw size={16} /> Atualizar</button>
      </header>

      {available?.max ? (
        <div className="manager-source"><BarChart3 size={18} /><span>
          <strong>Período analisado: {periodLabel(start, end)}</strong>
          <small>Dados disponíveis de {shortIsoDate(available.min)} a {shortIsoDate(available.max)} · comparação com {data ? periodLabel(data.prevStart, data.prevEnd) : '—'}</small>
        </span></div>
      ) : null}

      <section className="manager-panel">
        <div className="manager-panel-heading"><h2>Filtros</h2><span>{selected.length ? `${selected.length} loja(s)` : 'Rede inteira'}</span></div>
        <div className="manager-controls" style={{ flexWrap: 'wrap', gap: 8, alignItems: 'flex-end' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <button type="button" className="manager-small-button" aria-pressed={selected.length === 0}
              onClick={() => setSelected([])}
              style={selected.length === 0 ? { outline: '2px solid currentColor' } : undefined}>Rede</button>
            {STORES.map(([code, name]) => (
              <button type="button" key={code} className="manager-small-button" aria-pressed={selected.includes(code)}
                onClick={() => toggleStore(code)}
                style={selected.includes(code) ? { outline: '2px solid currentColor' } : undefined}>{name}</button>
            ))}
          </div>
          <label className="manager-select">De
            <input type="date" value={start} max={end} min={available?.min || undefined}
              onChange={(event) => setStart(event.target.value)} />
          </label>
          <label className="manager-select">Até
            <input type="date" value={end} min={start} max={available?.max || undefined}
              onChange={(event) => setEnd(event.target.value)} />
          </label>
        </div>
      </section>

      {loading && !data ? <LoadingState /> : null}
      {error ? <DataStatusBanner error={error} /> : null}

      {data && totals ? (
        totals.fat > 0 ? (
          <>
            <section className="manager-kpis">
              <article><small>Faturamento</small><strong>{money(totals.fat)}</strong><span><VarBadge value={totals.varFat} /> vs. período anterior</span></article>
              <article><small>Lucro (venda − custo)</small><strong>{money(totals.lucro)}</strong><span><VarBadge value={totals.varLucro} /> vs. período anterior</span></article>
              <article><small>Margem</small><strong>{totals.margem === null ? '—' : pctBr(totals.margem, 2)}</strong><span>Anterior: {totals.pMargem === null ? '—' : pctBr(totals.pMargem, 2)}</span></article>
              <article><small>Cupons</small><strong>{INT.format(totals.cupons)}</strong><span><VarBadge value={totals.varCupons} /> vs. período anterior</span></article>
              <article><small>Ticket médio</small><strong>{money(totals.ticket)}</strong><span>Anterior: {money(totals.pTicket)}</span></article>
            </section>

            {suspects.length ? (
              <p className="manager-notice manager-notice--warning" role="alert">
                <strong>⚠ Lucro/margem distorcidos:</strong> {suspects.length} produto(s) desta competência estão com custo provavelmente errado no cadastro (custo maior que o dobro da venda). Margem da competência <strong>sem esses itens: {adjusted?.margem === null || adjusted?.margem === undefined ? '—' : pctBr(adjusted.margem, 2)}</strong>. Lista detalhada na seção “Produtos”.
              </p>
            ) : null}

            <section className="manager-panel">
              <div className="manager-panel-heading"><h2><BarChart3 size={18} /> Faturamento por dia</h2><span>{series.length} dia(s)</span></div>
              {series.length ? (
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 180, overflowX: 'auto', padding: '8px 2px' }}>
                  {series.map((point) => (
                    <div key={point.date} title={`${shortIsoDate(point.date)} · ${money(point.value)}`}
                      style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, minWidth: 18, flex: '1 0 18px' }}>
                      <div style={{ width: '100%', height: `${maxBar ? Math.max(2, (point.value / maxBar) * 150) : 2}px`, background: 'var(--brand-green)', borderRadius: '3px 3px 0 0' }} />
                      <small style={{ fontSize: 11, color: 'var(--ink-500, #5b6a62)', whiteSpace: 'nowrap' }}>{point.date.slice(8, 10)}</small>
                    </div>
                  ))}
                </div>
              ) : <p className="manager-empty">Sem movimento no período.</p>}
            </section>

            <section className="manager-panel">
              <div className="manager-panel-heading"><h2>Ranking por setor</h2><span>{sectorRows.length} setores</span></div>
              {sectorRows.length ? <div className="manager-table-scroll"><table className="manager-table">
                <thead><tr><th>Setor</th><th>Faturamento</th><th>Participação</th><th>Lucro</th><th>Margem</th><th>Itens</th></tr></thead>
                <tbody>{sectorRows.slice(0, 40).map((s) => (
                  <tr key={s.code}>
                    <th scope="row"><strong>{s.name}</strong></th>
                    <td>{money(s.fat)}</td>
                    <td><div className="insight-meter insight-meter--sales"><span style={{ width: `${Math.min(s.share, 100)}%` }} /></div>{pctBr(s.share, 1)}</td>
                    <td>{money(s.lucro)}</td>
                    <td className={s.margem !== null && s.margem < 0 ? 'manager-negative' : undefined}>{s.margem === null ? '—' : pctBr(s.margem, 1)}</td>
                    <td>{QTD.format(s.itens)}</td>
                  </tr>
                ))}</tbody>
              </table></div> : <p className="manager-empty">Sem setores no período.</p>}
            </section>

            <section className="manager-panel">
              <div className="manager-panel-heading"><h2><PackageSearch size={18} /> Produtos</h2><span>competência {periodLabel(firstOfMonthIso(start), firstOfMonthIso(end), { short: true })}</span></div>
              <p className="manager-explanation">Ranking por produto é mensal (fonte do Oracle). Preço/venda e promoção refletem o mês selecionado.</p>
              {suspects.length ? (
                <div className="manager-table-scroll" style={{ marginBottom: 12 }}>
                  <p className="manager-explanation" style={{ marginTop: 0 }}><strong>⚠ Custo suspeito</strong> — provável erro de cadastro no SUPERUS. Estes itens não entram na “margem sem suspeitos”. Corrija o custo no sistema.</p>
                  <table className="manager-table">
                    <thead><tr><th>Produto</th><th>Setor</th><th>Venda</th><th>“Lucro” calculado</th></tr></thead>
                    <tbody>{suspects.slice(0, 12).map((p) => (
                      <tr key={`s-${p.code}`}>
                        <th scope="row"><strong>{p.name}</strong><small>cód. {p.code}</small></th>
                        <td>{p.sector || '—'}</td>
                        <td>{money(p.fat)}</td>
                        <td className="manager-negative">{money(p.lucro)}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              ) : null}
              <div className="manager-controls" style={{ marginBottom: 12 }}>
                <label className="manager-select" style={{ flex: 1, minWidth: 220 }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Search size={14} /> Buscar produto por nome</span>
                  <input type="search" value={term} placeholder="ex.: PAO FRANCES, LEITE, COCA..." onChange={(event) => setTerm(event.target.value)} />
                </label>
              </div>
              {filteredProducts.length ? <div className="manager-table-scroll"><table className="manager-table">
                <thead><tr><th>Produto</th><th>Setor</th><th>Qtd</th><th>Faturamento</th><th>Lucro</th><th>Margem</th><th>Promoção</th></tr></thead>
                <tbody>{filteredProducts.slice(productPager.start, productPager.end).map((p) => (
                  <tr key={p.code}>
                    <th scope="row"><strong>{p.name}</strong>{isCostSuspect(p) ? <span title="Custo provavelmente incorreto no cadastro" style={{ color: 'crimson' }}> ⚠</span> : null}<small>cód. {p.code}</small></th>
                    <td>{p.sector || '—'}</td>
                    <td>{QTD.format(p.qtd)}</td>
                    <td>{money(p.fat)}</td>
                    <td>{money(p.lucro)}</td>
                    <td className={p.margem !== null && p.margem < 0 ? 'manager-negative' : undefined}>{p.margem === null ? '—' : pctBr(p.margem, 1)}</td>
                    <td>{p.promoQtd > 0 ? money(p.promoFat) : '—'}</td>
                  </tr>
                ))}</tbody>
              </table><Pager pager={productPager} label="produtos" /></div> : <p className="manager-empty">{term ? `Nenhum produto encontrado para “${term}”.` : 'Sem produtos na competência.'}</p>}
            </section>
          </>
        ) : <EmptyState message="Nenhuma venda sincronizada para este período ainda. A primeira carga de histórico roda na sincronização das 5h." />
      ) : !loading && !error ? <EmptyState message="Selecione um período para consultar as vendas." /> : null}
    </div>
  )
}
