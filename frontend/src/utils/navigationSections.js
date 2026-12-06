// Navegação organizada por tarefa, sem alterar rotas nem permissões.
// "Inteligência" e "Gestão" foram escondidas do menu a pedido (serão reaproveitadas
// mais tarde). As páginas continuam no código e acessíveis por URL — para trazer
// de volta, basta remover a rota do HIDDEN_ROUTES. Configurações segue visível.
const HIDDEN_ROUTES = new Set([
  // "Inteligência" (escondida por enquanto) — /comparativo e /pareto-perdas
  // voltaram ao menu no subgrupo ANÁLISE DE PERDAS (dados Oracle já no ar).
  '/radar', '/consultor-vendas', '/diagnostico-vendas',
  '/historico-produtos', '/analise-ia',
  // "Gestão" (escondida por enquanto) — /configuracoes NÃO entra: continua no menu
  '/planos-acao', '/saude-dados',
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
    key: 'perdas-analytics',
    title: 'ANÁLISE DE PERDAS',
    routes: ['/perdas-alertas', '/comparativo', '/pareto-perdas'],
  },
  {
    key: 'tabloide',
    title: 'TABLOIDE & CARTAZES',
    routes: ['/tabloide', '/tabloide-efetividade', '/cartazes'],
  },
  {
    key: 'sistema',
    title: 'SISTEMA',
    routes: ['/configuracoes'],
  },
]

const KNOWN_REPORT_ROUTES = new Set(
  REPORT_SUBSECTIONS.flatMap((section) => section.routes),
)

export function groupVisibleNavigation(items = []) {
  const reports = []
  for (const item of items) {
    if (HIDDEN_ROUTES.has(item.to)) continue // escondido do menu (página mantida)
    reports.push(item) // o que sobra fica no bloco "Relatórios"
  }
  // "Inteligência" e "Gestão" seguem escondidas: seções vazias para o AppShell
  // não montar grupos recolhíveis.
  return { reports, intelligence: [], management: [] }
}

// Divide os relatórios visíveis em subgrupos com título (VENDAS, PRODUTOS…),
// preservando a ordem de cada item. Rotas sem subgrupo caem num bloco geral.
export function splitReportSections(reports = []) {
  const sections = REPORT_SUBSECTIONS
    .map((section) => ({
      key: section.key,
      title: section.title,
      items: reports.filter((item) => section.routes.includes(item.to)),
    }))
    .filter((section) => section.items.length)

  const others = reports.filter((item) => !KNOWN_REPORT_ROUTES.has(item.to))
  if (others.length) {
    sections.push({ key: 'outros', title: 'RELATÓRIOS', items: others })
  }
  return sections
}

export function groupForPath() {
  // Sem agrupamentos recolhíveis no menu por enquanto; tudo pertence a "reports".
  return 'reports'
}
