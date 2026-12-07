import { AlertTriangle, ClipboardCheck, Plus, RefreshCw, ShieldAlert, TrendingUp, Target } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { hasPermission } from '../auth/permissions'
import { supabase } from '../lib/supabase'
import DataStatusBanner from '../components/DataStatusBanner'
import { Pager, usePager } from '../components/Pager'
import { EmptyState, LoadingState } from '../components/States'
import useAsyncData from '../hooks/useAsyncData'
import { getLatestLossRun } from '../services/losses'
import { money, periodLabel } from '../utils/formatters'
import { storeTag } from '../utils/losses'
import { buildLossAlerts, buildStoreBenchmark, LOSS_ALERT_THRESHOLDS } from '../utils/lossAnalytics'
import { followUpSummary, linkPlansToAlerts, occurrencePlanHref } from '../utils/lossOccurrences'
import '../styles/management-intelligence.css'

const DECIMAL = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const asPercent = (value) => (value === null || value === undefined ? '—' : DECIMAL.format(value) + '%')

const TYPE_META = {
  yoy: { label: 'Pico vs ano anterior', icon: TrendingUp },
  benchmark: { label: 'Acima da rede', icon: ShieldAlert },
  meta: { label: 'Setor acima da meta', icon: Target },
}

const FOLLOW_UP = {
  SEM_PLANO: { label: 'Sem plano', tone: 'alert' },
  PENDENTE: { label: 'Pendente', tone: 'neutral' },
  EM_ANDAMENTO: { label: 'Em andamento', tone: 'neutral' },
  VENCIDO: { label: 'Prazo vencido', tone: 'alert' },
  CONCLUIDO: { label: 'Concluído', tone: 'done' },
}

const FILTERS = [
  ['', 'Todas'],
  ['SEM_PLANO', 'Sem plano'],
  ['ACOMPANHANDO', 'Em acompanhamento'],
  ['VENCIDO', 'Prazo vencido'],
  ['CONCLUIDO', 'Concluídas'],
]

const matchesFilter = (item, filter) =>
  !filter ||
  (filter === 'ACOMPANHANDO' ? ['PENDENTE', 'EM_ANDAMENTO'].includes(item.followUp) : item.followUp === filter)

// Mesma leitura de Planos de ação; se o papel não puder ler a tabela, a tela
// continua mostrando os alertas, só sem a coluna de acompanhamento preenchida.
async function fetchLossPlans() {
  const { data, error } = await supabase
    .from('store_action_plans')
    .select('id,store_code,department,sector,title,status,due_date,created_at')
    .eq('department', 'PERDAS')
    .order('created_at', { ascending: false })
    .limit(500)
  if (error) throw error
  return data || []
}

export default function PerdasAlertasPage() {
  const { role } = useAuth()
  const canPlan = hasPermission(role, 'planosAcao')
  const { data, loading, error, refreshing, refresh } = useAsyncData(() => getLatestLossRun(), [])
  const plansState = useAsyncData(() => (canPlan ? fetchLossPlans() : Promise.resolve([])), [canPlan])
  const [filter, setFilter] = useState('')

  const rows = data?.rows || []
  const benchmark = useMemo(() => buildStoreBenchmark(rows), [rows])
  const occurrences = useMemo(
    () =>
      linkPlansToAlerts(buildLossAlerts(rows), plansState.data || [], {
        since: String(data?.current_start || '').slice(0, 10),
        today: new Date().toLocaleDateString('en-CA'),
      }),
    [rows, plansState.data, data?.current_start],
  )
  const alerts = occurrences
  const followUp = useMemo(() => followUpSummary(occurrences), [occurrences])
  const visible = useMemo(() => occurrences.filter((item) => matchesFilter(item, filter)), [occurrences, filter])
  const competencia = data ? periodLabel(data.current_start, data.current_end) : ''
  const pager = usePager(visible.length, 10, (data?.current_start || '') + '|' + filter)
  const plansReady = canPlan && !plansState.error && Boolean(plansState.data)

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
            Picos de perda vs ano anterior, lojas acima da média da rede e setores acima da meta.
            Cada ocorrência mostra se já tem plano de ação e em que situação ele está.
          </p>
        </div>
        <button
          type="button"
          className="manager-refresh"
          disabled={refreshing || plansState.refreshing}
          onClick={() => {
            refresh()
            plansState.refresh()
          }}
        >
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
            {plansReady ? (
              <article>
                <small>Acompanhamento</small>
                <strong>
                  {followUp.covered} de {followUp.total}
                </strong>
                <span>
                  {followUp.SEM_PLANO} sem plano · {followUp.VENCIDO} com prazo vencido
                </span>
              </article>
            ) : null}
            <article>
              <small>Loja com maior % perda</small>
              <strong className="manager-kpi-text">{piorLoja ? storeTag(piorLoja.store_code) : '—'}</strong>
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
            {canPlan && plansState.error ? (
              <p className="manager-notice manager-notice--warning" role="alert">
                Não foi possível ler os planos de ação; a situação de cada ocorrência não aparece agora.
              </p>
            ) : null}
            {plansReady && alerts.length ? (
              <div className="occurrence-filters" role="group" aria-label="Filtrar ocorrências por acompanhamento">
                {FILTERS.map(([value, label]) => {
                  const count = occurrences.filter((item) => matchesFilter(item, value)).length
                  return (
                    <button
                      key={value || 'all'}
                      type="button"
                      className="manager-small-button"
                      aria-pressed={filter === value}
                      onClick={() => setFilter(value)}
                    >
                      {label} <b>{count}</b>
                    </button>
                  )
                })}
              </div>
            ) : null}
            {visible.length ? (
              <div className="manager-table-scroll">
                <table className="manager-table occurrence-table">
                  <thead>
                    <tr>
                      <th>Prioridade</th>
                      <th>Tipo</th>
                      <th>Loja</th>
                      <th>Detalhe</th>
                      <th>Valor</th>
                      {plansReady ? <th>Acompanhamento</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {visible.slice(pager.start, pager.end).map((alert, index) => {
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
                            <strong className={`occurrence-status occurrence-status--${alert.severity === 'alta' ? 'alert' : 'warning'}`}>
                              {alert.severity === 'alta' ? 'ALTA' : 'ATENÇÃO'}
                            </strong>
                          </td>
                          <td>
                            <span className="manager-inline-icon">
                              <Icon size={14} /> {meta.label}
                            </span>
                          </td>
                          <th scope="row">
                            <strong>{storeTag(alert.store_code)}</strong>
                          </th>
                          <td>{detail}</td>
                          <td className="manager-negative">{money(alert.loss_value)}</td>
                          {plansReady ? (
                            <td>
                              <div className="occurrence-follow-up">
                                <span className={`occurrence-status occurrence-status--${FOLLOW_UP[alert.followUp].tone}`}>
                                  {FOLLOW_UP[alert.followUp].label}
                                </span>
                                {alert.plan ? (
                                  <Link className="occurrence-action" to="/planos-acao" title={alert.plan.title}>
                                    <ClipboardCheck size={14} aria-hidden="true" /> Ver plano
                                    {alert.plan.due_date ? <small>prazo {alert.plan.due_date.split('-').reverse().join('/')}</small> : null}
                                  </Link>
                                ) : (
                                  <Link className="occurrence-action occurrence-action--create" to={occurrencePlanHref(alert, competencia)}>
                                    <Plus size={14} aria-hidden="true" /> Criar plano
                                  </Link>
                                )}
                              </div>
                            </td>
                          ) : null}
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                <Pager pager={pager} label="ocorrências" />
              </div>
            ) : alerts.length ? (
              <p className="manager-empty">Nenhuma ocorrência nesta situação.</p>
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
              <table className="manager-table benchmark-table">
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
                        <strong>{storeTag(store.store_code)}</strong>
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
