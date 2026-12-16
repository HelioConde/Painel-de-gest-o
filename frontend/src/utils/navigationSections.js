// Navegação organizada por tarefa, sem alterar rotas nem permissões.
// Todas as telas aparecem no menu (respeitando a permissão de cada perfil).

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
    key: 'analise-comercial',
    title: 'ANÁLISE COMERCIAL',
    routes: ['/radar', '/consultor-vendas', '/diagnostico-vendas', '/analise-ia'],
  },
  {
    key: 'produtos',
    title: 'PRODUTOS & PERDAS',
    routes: ['/curva-abc', '/perdas'],
  },
  {
    key: 'perdas-analytics',
    title: 'ANÁLISE DE PERDAS',
    routes: ['/perdas-alertas', '/comparativo', '/pareto-perdas', '/historico-produtos'],
  },
  {
    key: 'tabloide',
    title: 'TABLOIDE & CARTAZES',
    routes: ['/tabloide', '/tabloide-efetividade', '/cartazes', '/etiquetas'],
  },
  {
    key: 'sistema',
    title: 'SISTEMA',
    routes: ['/planos-acao', '/saude-dados', '/configuracoes'],
  },
]

const KNOWN_REPORT_ROUTES = new Set(
  REPORT_SUBSECTIONS.flatMap((section) => section.routes),
)

export function groupVisibleNavigation(items = []) {
  // Tudo fica em "Relatórios" (dividido em subgrupos por splitReportSections);
  // seções vazias para o AppShell não montar grupos recolhíveis.
  return { reports: [...items], intelligence: [], management: [] }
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
