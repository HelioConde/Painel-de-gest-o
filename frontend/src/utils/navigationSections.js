// Navegação organizada por tarefa, sem alterar rotas nem permissões.
// "Inteligência" e "Gestão" foram escondidas do menu a pedido (serão reaproveitadas
// mais tarde). As páginas continuam no código e acessíveis por URL — para trazer
// de volta, basta remover a rota do HIDDEN_ROUTES. Configurações segue visível.
const HIDDEN_ROUTES = new Set([
  // "Inteligência" (escondida por enquanto)
  '/comparativo', '/radar', '/consultor-vendas', '/diagnostico-vendas',
  '/pareto-perdas', '/historico-produtos', '/analise-ia',
  // "Gestão" (escondida por enquanto) — /configuracoes NÃO entra: continua no menu
  '/planos-acao', '/saude-dados',
])

export function groupVisibleNavigation(items = []) {
  const sections = { reports: [], intelligence: [], management: [] }
  for (const item of items) {
    if (HIDDEN_ROUTES.has(item.to)) continue // escondido do menu (página mantida)
    sections.reports.push(item) // o que sobra fica no bloco "Relatórios"
  }
  return sections
}

export function groupForPath() {
  // Sem agrupamentos no menu por enquanto; tudo pertence a "reports".
  return 'reports'
}
