import { AlertTriangle, RefreshCw, ShieldAlert, TrendingUp, Target } from 'lucide-react'
import { useMemo } from 'react'
import DataStatusBanner from '../components/DataStatusBanner'
import { EmptyState, LoadingState } from '../components/States'
import useAsyncData from '../hooks/useAsyncData'
import { getLatestLossRun } from '../services/losses'
import { money, periodLabel } from '../utils/formatters'
import { buildLossAlerts, buildStoreBenchmark, LOSS_ALERT_THRESHOLDS } from '../utils/lossAnalytics'
import '../styles/management-intelligence.css'

const DECIMAL = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const asPercent = (value) => (value === null || value === undefined ? '—' : DECIMAL.format(value) + '%')

const TYPE_META = {
  yoy: { label: 'Pico vs ano anterior', icon: TrendingUp },
  benchmark: { label: 'Acima da rede', icon: ShieldAlert },
  meta: { label: 'Setor acima da meta', icon: Target },
}

export default function PerdasAlertasPage() {
  const { data, loading, error, refreshing, refresh } = useAsyncData(() => getLatestLossRun(), [])

  const rows = data?.rows || []
  const alerts = useMemo(() => buildLossAlerts(rows), [rows])
  const benchmark = useMemo(() => buildStoreBenchmark(rows), [rows])

  const altas = alerts.filter((item) => item.severity === 'alta')
  const medias = alerts.filter((item) => item.severity !== 'alta')
  const piorLoja = benchmark.stores[0] || null

  return (
    <div className="page page-tight manager-page page-view-enter">
      <header className="manager-header">
        <div>
          <span className="manager-eyebrow">
            <AlertTriangle size={17} /> PREVENÇÃO DE PERDAS <b className="feature-new-badge">NOVO</b>
          </span>
          <h1>Alertas de perda</h1>
          <p>
            Picos de perda vs ano anterior, lojas acima da média da rede e setores acima da meta —
            reunidos para triagem rápida.
          </p>
        </div>
        <button type="button" className="manager-refresh" disabled={refreshing} onClick={refresh}>
          <RefreshCw size={16} /> Atualizar
        </button>
      </header>

      {loading && !data ? <LoadingState /> : null}
      {error ? <DataStatusBanner error={error} /> : null}

      {data ? (
        <>
          <div className="manager-source">
            <AlertTriangle size={18} />
            <span>
              <strong>Competência {periodLabel(data.current_start, data.current_end)}</strong>
              <small>
                {data.complete ? '6 lojas presentes' : 'Competência parcial'} · última coleta
                disponível
              </small>
            </span>
          </div>
          {!data.complete ? (
            <p className="manager-notice manager-notice--warning" role="alert">
              Competência parcial: faltam lojas. Os alertas cobrem apenas as lojas com coleta.
            </p>
          ) : null}

          <section className="manager-kpis">
            <article>
              <small>Alertas no período</small>
              <strong>{alerts.length}</strong>
              <span>
                {altas.length} de prioridade alta · {medias.length} de atenção
              </span>
            </article>
            <article>
              <small>Perda da rede</small>
              <strong>{money(benchmark.network.loss_value)}</strong>
              <span>{asPercent(benchmark.network.loss_percent)} do faturamento</span>
            </article>
            <article>
              <small>Loja com maior % perda</small>
              <strong>{piorLoja ? piorLoja.store_name : '—'}</strong>
              <span>
                {piorLoja ? `${asPercent(piorLoja.loss_percent)} · ${money(piorLoja.loss_value)}` : 'Sem dados'}
              </span>
            </article>
          </section>

          <section className="manager-panel">
            <div className="manager-panel-heading">
              <h2>Ocorrências</h2>
              <span>Ordenadas por prioridade e valor</span>
            </div>
            {alerts.length ? (
              <div className="manager-table-scroll">
                <table className="manager-table">
                  <thead>
                    <tr>
                      <th>Prioridade</th>
                      <th>Tipo</th>
                      <th>Loja</th>
                      <th>Detalhe</th>
                      <th>Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {alerts.map((alert, index) => {
                      const meta = TYPE_META[alert.type] || { label: alert.type, icon: AlertTriangle }
                      const Icon = meta.icon
                      const detail =
                        alert.type === 'yoy'
                          ? `Perda subiu ${asPercent(alert.variation)} vs ano anterior`
                          : alert.type === 'benchmark'
                            ? `${asPercent(alert.loss_percent)} · ${DECIMAL.format(alert.gap_pp)} p.p. acima da rede`
                            : `${alert.sector}: ${asPercent(alert.percent)} (meta ${alert.target}%)`
                      return (
                        <tr key={`${alert.type}-${alert.store_code}-${alert.sector || index}`}>
                          <td>
                            <strong className={`pareto-class pareto-class-${alert.severity === 'alta' ? 'A' : 'B'}`}>
                              {alert.severity === 'alta' ? 'ALTA' : 'ATENÇÃO'}
                            </strong>
                          </td>
                          <td>
                            <span className="manager-inline-icon">
                              <Icon size={14} /> {meta.label}
                            </span>
                          </td>
                          <th scope="row">
                            <strong>{alert.store_name}</strong>
                            <small>Loja {alert.store_code}</small>
                          </th>
                          <td>{detail}</td>
                          <td className="manager-negative">{money(alert.loss_value)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="manager-empty">
                Nenhum alerta no período: nenhuma loja com pico YoY ≥ {LOSS_ALERT_THRESHOLDS.yoySpikePercent}%,
                acima da rede ou com setor fora da meta.
              </p>
            )}
          </section>

          <section className="manager-panel">
            <div className="manager-panel-heading">
              <h2>Benchmark de % perda por loja</h2>
              <span>Perda sobre faturamento, do maior para o menor</span>
            </div>
            <div className="manager-table-scroll">
              <table className="manager-table">
                <thead>
                  <tr>
                    <th>Posição</th>
                    <th>Loja</th>
                    <th>% perda</th>
                    <th>vs rede</th>
                    <th>Valor perdido</th>
                  </tr>
                </thead>
                <tbody>
                  {benchmark.stores.map((store) => (
                    <tr key={store.store_code}>
                      <td>{store.rank}</td>
                      <th scope="row">
                        <strong>{store.store_name}</strong>
                        <small>Loja {store.store_code}</small>
                      </th>
                      <td>{asPercent(store.loss_percent)}</td>
                      <td className={store.vs_network_pp > 0 ? 'manager-negative' : 'manager-positive'}>
                        {store.vs_network_pp === null
                          ? '—'
                          : `${store.vs_network_pp > 0 ? '+' : ''}${DECIMAL.format(store.vs_network_pp)} p.p.`}
                      </td>
                      <td>{money(store.loss_value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <p className="manager-explanation">
            Limiares: pico YoY a partir de {LOSS_ALERT_THRESHOLDS.yoySpikePercent}% de aumento sobre o
            ano anterior; desvio de benchmark a partir de {LOSS_ALERT_THRESHOLDS.benchmarkGapPP} p.p.
            acima da rede; estouro de meta pelos alvos por setor. Lojas com perda abaixo de{' '}
            {money(LOSS_ALERT_THRESHOLDS.minStoreLoss)} não geram alerta de loja (ruído).
          </p>
        </>
      ) : !loading && !error ? (
        <EmptyState message="Sem competência de perdas disponível." />
      ) : null}
    </div>
  )
}
