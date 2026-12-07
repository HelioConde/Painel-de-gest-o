import test from 'node:test'
import assert from 'node:assert/strict'
import { groupForPath, groupVisibleNavigation, splitReportSections } from '../src/utils/navigationSections.js'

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
  { to: '/consultor-vendas', label: 'Consultor de Vendas', isNew: true },
  { to: '/diagnostico-vendas', label: 'Diagnóstico de Vendas', isNew: true },
  { to: '/pareto-perdas', label: 'Curva ABC / Pareto', isNew: true },
  { to: '/saude-dados', label: 'Saúde dos Dados', isNew: true },
  { to: '/planos-acao', label: 'Planos de Ação', isNew: true },
  { to: '/historico-produtos', label: 'Histórico de Produtos', isNew: true },
  { to: '/analise-ia', label: 'Análise com IA' },
  { to: '/cartazes', label: 'Cartazes' },
  { to: '/configuracoes', label: 'Configurações' },
]

test('todas as telas autorizadas aparecem no menu, sem duplicatas', () => {
  const sections = groupVisibleNavigation(items)
  assert.deepEqual(sections.reports.map((item) => item.to), items.map((item) => item.to))
  assert.equal(sections.intelligence.length, 0)
  assert.equal(sections.management.length, 0)
  const flat = splitReportSections(sections.reports).flatMap((s) => s.items)
  assert.equal(flat.length, items.length)
  assert.equal(new Set(flat.map((item) => item.to)).size, flat.length)
})

test('telas antes escondidas caem no subgrupo certo (nenhuma em "RELATÓRIOS" geral)', () => {
  const byRoute = {}
  for (const s of splitReportSections(groupVisibleNavigation(items).reports)) {
    for (const item of s.items) byRoute[item.to] = s.title
  }
  assert.equal(byRoute['/radar'], 'ANÁLISE COMERCIAL')
  assert.equal(byRoute['/consultor-vendas'], 'ANÁLISE COMERCIAL')
  assert.equal(byRoute['/diagnostico-vendas'], 'ANÁLISE COMERCIAL')
  assert.equal(byRoute['/analise-ia'], 'ANÁLISE COMERCIAL')
  assert.equal(byRoute['/historico-produtos'], 'ANÁLISE DE PERDAS')
  assert.equal(byRoute['/planos-acao'], 'SISTEMA')
  assert.equal(byRoute['/saude-dados'], 'SISTEMA')
  assert.equal(Object.values(byRoute).includes('RELATÓRIOS'), false)
})

test('só mostra o que o perfil autoriza', () => {
  const allowed = items.filter((item) => ['/perdas', '/radar'].includes(item.to))
  assert.deepEqual(groupVisibleNavigation(allowed).reports.map((item) => item.to), ['/perdas', '/radar'])
})

test('groupForPath sempre retorna "reports" (sem agrupamentos no menu)', () => {
  assert.equal(groupForPath('/radar'), 'reports')
  assert.equal(groupForPath('/planos-acao'), 'reports')
  assert.equal(groupForPath('/mensal'), 'reports')
})

test('mantém relatórios futuros visíveis como rota principal', () => {
  const sections = groupVisibleNavigation([{ to: '/nova-rota', label: 'Nova tela' }])
  assert.equal(sections.reports[0].to, '/nova-rota')
})
