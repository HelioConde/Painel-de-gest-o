// Navegação organizada por tarefa, sem alterar rotas nem permissões.
const ANALYSIS_ROUTES = new Set([
  '/comparativo', '/radar', '/consultor-vendas', '/diagnostico-vendas',
  '/pareto-perdas', '/historico-produtos', '/analise-ia',
])
const MANAGEMENT_ROUTES = new Set([
  '/planos-acao', '/saude-dados', '/configuracoes',
])

// Subgrupos dentro de RELATÓRIOS: quebram a lista longa em blocos legíveis.
// A ordem aqui é a ordem de exibição; a ordem dentro de cada bloco segue a
// ordem original do menu (NAV). Rotas não listadas caem num bloco geral.
const REPORT_SUBSECTIONS = [
  {
    key: 'vendas',
    title: 'VENDAS',
    routes: [
      '/eventos', '/tempo-real', '/diaria', '/mensal',
      '/fechamento-mensal', '/venda-setor', '/ticket-medio',
    ],
  },
  {
    key: 'produtos',
    title: 'PRODUTOS & PERDAS',
    routes: ['/curva-abc', '/perdas'],
  },
  {
    key: 'tabloide',
    title: 'TABLOIDE & CARTAZES',
    routes: ['/tabloide', '/tabloide-efetividade', '/cartazes'],
  },
]

const KNOWN_REPORT_ROUTES = new Set(
  REPORT_SUBSECTIONS.flatMap((section) => section.routes),
)

export function groupVisibleNavigation(items = []) {
  const reports = []
  const intelligence = []
  const management = []
  for (const item of items) {
    if (ANALYSIS_ROUTES.has(item.to)) intelligence.push(item)
    else if (MANAGEMENT_ROUTES.has(item.to)) management.push(item)
    else reports.push(item) // rotas futuras continuam visíveis
  }

  // Quebra os relatórios em subgrupos preservando a ordem de cada item.
  const reportSections = REPORT_SUBSECTIONS
    .map((section) => ({
      key: section.key,
      title: section.title,
      items: reports.filter((item) => section.routes.includes(item.to)),
    }))
    .filter((section) => section.items.length)

  // Rotas novas ainda não mapeadas a um subgrupo continuam visíveis.
  const others = reports.filter((item) => !KNOWN_REPORT_ROUTES.has(item.to))
  if (others.length) {
    reportSections.push({ key: 'outros', title: 'RELATÓRIOS', items: others })
  }

  return { reports, reportSections, intelligence, management }
}

export function groupForPath(pathname = '') {
  const matches = (route) => pathname === route || pathname.startsWith(route + '/')
  if ([...ANALYSIS_ROUTES].some(matches)) return 'intelligence'
  if ([...MANAGEMENT_ROUTES].some(matches)) return 'management'
  return 'reports'
}
