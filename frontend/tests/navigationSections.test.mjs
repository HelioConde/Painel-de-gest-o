import test from 'node:test'
import assert from 'node:assert/strict'
import { groupForPath, groupVisibleNavigation } from '../src/utils/navigationSections.js'

const items = [
  { to: '/eventos', label: 'Eventos' },
  { to: '/diaria', label: 'Venda Diária' },
  { to: '/mensal', label: 'Venda Mensal' },
  { to: '/fechamento-mensal', label: 'Fechamento Mensal' },
  { to: '/tabloide', label: 'Tabloide' },
  { to: '/perdas', label: 'Perdas' },
  { to: '/perdas-alertas', label: 'Alertas de Perda', isNew: true },
  { to: '/comparativo', label: 'Comparativo de Lojas', isNew: true },
  { to: '/radar', label: 'Radar das Lojas', isNew: true },
  { to: '/diagnostico-vendas', label: 'Diagnóstico de Vendas', isNew: true },
  { to: '/pareto-perdas', label: 'Curva ABC / Pareto', isNew: true },
  { to: '/saude-dados', label: 'Saúde dos Dados', isNew: true },
  { to: '/planos-acao', label: 'Planos de Ação', isNew: true },
  { to: '/historico-produtos', label: 'Histórico de Produtos', isNew: true },
  { to: '/analise-ia', label: 'Análise com IA' },
  { to: '/cartazes', label: 'Cartazes' },
  { to: '/configuracoes', label: 'Configurações' },
]

// Rotas ainda escondidas do menu (páginas mantidas). /comparativo e /pareto-perdas
// voltaram ao menu no subgrupo ANÁLISE DE PERDAS (dados Oracle já no ar).
const HIDDEN = [
  '/radar', '/consultor-vendas', '/diagnostico-vendas',
  '/historico-produtos', '/analise-ia',
  '/planos-acao', '/saude-dados',
]

test('esconde Inteligência e Gestão; o resto fica em Relatórios', () => {
  const sections = groupVisibleNavigation(items)
  // Tudo que sobra vai para "reports"; /configuracoes NÃO é escondido.
  // As telas de análise de perdas (alertas/comparativo/pareto) agora aparecem.
  assert.deepEqual(sections.reports.map((item) => item.to),
    ['/eventos','/diaria','/mensal','/fechamento-mensal','/tabloide','/perdas',
     '/perdas-alertas','/comparativo','/pareto-perdas','/cartazes','/configuracoes'])
  // As seções Inteligência e Gestão não são mais montadas.
  assert.equal(sections.intelligence.length, 0)
  assert.equal(sections.management.length, 0)
  // Nenhuma rota escondida vaza para qualquer seção.
  const visiveis = new Set(Object.values(sections).flat().map((item) => item.to))
  for (const rota of HIDDEN) assert.equal(visiveis.has(rota), false)
  // Sem duplicatas.
  const flat = Object.values(sections).flat()
  assert.equal(new Set(flat.map((item) => item.to)).size, flat.length)
})

test('rotas ainda escondidas não aparecem mesmo que autorizadas por perfil', () => {
  const allowed = items.filter((item) => ['/perdas','/radar','/analise-ia','/historico-produtos'].includes(item.to))
  const sections = groupVisibleNavigation(allowed)
  // Só /perdas é visível; radar/analise-ia/histórico seguem escondidos.
  assert.deepEqual(sections.reports.map((item) => item.to), ['/perdas'])
  assert.equal(sections.intelligence.length, 0)
  assert.equal(sections.management.length, 0)
})

test('groupForPath sempre retorna "reports" (sem agrupamentos no menu)', () => {
  assert.equal(groupForPath('/radar'), 'reports')
  assert.equal(groupForPath('/pareto-perdas/detalhes'), 'reports')
  assert.equal(groupForPath('/planos-acao'), 'reports')
  assert.equal(groupForPath('/configuracoes'), 'reports')
  assert.equal(groupForPath('/mensal'), 'reports')
})

test('mantém relatórios futuros visíveis como rota principal', () => {
  const sections = groupVisibleNavigation([{ to: '/nova-rota', label: 'Nova tela' }])
  assert.equal(sections.reports[0].to, '/nova-rota')
  assert.equal(sections.intelligence.length, 0)
  assert.equal(sections.management.length, 0)
})
