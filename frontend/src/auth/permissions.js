export const PERMISSIONS = {
  gerencia: {
    eventos: true,
    vendaSetor: true,
    ticketMedio: true,
    curvaAbc: true,
    vendaTempoReal: true,
    vendaDiaria: true,
    vendaMensal: true,
    fechamentoMensal: true,
    perdas: false,
    comparativoLojas: true,
    paretoPerdas: false,
    diagnosticoVendas: true,
    consultorVendas: true,
    radarOportunidades: true,
    planosAcao: true,
    historicoProdutos: false,
    saudeDados: false,
    aiSales: true,
    aiLosses: false,
    cartazes: true,
    cartazesAdmin: true,
    tabloide: true,
    tabloideEfetividade: true,
    configuracoes: false,
  },
  prevencao: {
    eventos: false,
    vendaSetor: false,
    ticketMedio: false,
    curvaAbc: false,
    vendaTempoReal: false,
    vendaDiaria: false,
    vendaMensal: false,
    fechamentoMensal: false,
    perdas: true,
    comparativoLojas: true,
    paretoPerdas: true,
    diagnosticoVendas: false,
    consultorVendas: false,
    radarOportunidades: true,
    planosAcao: true,
    historicoProdutos: true,
    saudeDados: false,
    aiSales: false,
    aiLosses: true,
    cartazes: false,
    cartazesAdmin: false,
    tabloide: false,
    tabloideEfetividade: false,
    configuracoes: false,
  },
  admin: {
    eventos: true,
    vendaSetor: true,
    ticketMedio: true,
    curvaAbc: true,
    vendaTempoReal: true,
    vendaDiaria: true,
    vendaMensal: true,
    fechamentoMensal: true,
    perdas: true,
    comparativoLojas: true,
    paretoPerdas: true,
    diagnosticoVendas: true,
    consultorVendas: true,
    radarOportunidades: true,
    planosAcao: true,
    historicoProdutos: true,
    saudeDados: true,
    aiSales: true,
    aiLosses: true,
    cartazes: true,
    cartazesAdmin: true,
    tabloide: true,
    tabloideEfetividade: true,
    configuracoes: true,
  },
  atendimento: {
    eventos: false,
    vendaSetor: false,
    ticketMedio: false,
    curvaAbc: false,
    vendaTempoReal: false,
    vendaDiaria: false,
    vendaMensal: false,
    fechamentoMensal: false,
    perdas: false,
    comparativoLojas: false,
    paretoPerdas: false,
    diagnosticoVendas: false,
    consultorVendas: false,
    radarOportunidades: false,
    planosAcao: false,
    historicoProdutos: false,
    saudeDados: false,
    aiSales: false,
    aiLosses: false,
    cartazes: true,
    cartazesAdmin: false,
    tabloide: false,
    tabloideEfetividade: false,
    configuracoes: false,
  },
}

const ROUTE_PERMISSIONS = [
  { path: '/cartazes/admin-layout', permission: 'cartazesAdmin' },
  { path: '/configuracoes', permission: 'configuracoes' },
  { path: '/tabloide', permission: 'tabloide' },
  { path: '/cartazes', permission: 'cartazes' },
  { path: '/etiquetas', permission: 'cartazes' },
  { path: '/analise-ia', permission: 'aiAccess' },
  { path: '/radar', permission: 'radarOportunidades' },
  { path: '/consultor-vendas', permission: 'consultorVendas' },
  { path: '/diagnostico-vendas', permission: 'diagnosticoVendas' },
  { path: '/pareto-perdas', permission: 'paretoPerdas' },
  { path: '/comparativo', permission: 'comparativoLojas' },
  { path: '/saude-dados', permission: 'saudeDados' },
  { path: '/planos-acao', permission: 'planosAcao' },
  { path: '/historico-produtos', permission: 'historicoProdutos' },
  { path: '/perdas-alertas', permission: 'perdas' },
  { path: '/perdas', permission: 'perdas' },
  { path: '/fechamento-mensal', permission: 'fechamentoMensal' },
  { path: '/mensal', permission: 'vendaMensal' },
  { path: '/diaria', permission: 'vendaDiaria' },
  { path: '/eventos', permission: 'eventos' },
  { path: '/tempo-real', permission: 'vendaTempoReal' },
  { path: '/venda-setor', permission: 'vendaSetor' },
  { path: '/ticket-medio', permission: 'ticketMedio' },
  { path: '/curva-abc', permission: 'curvaAbc' },
  { path: '/tabloide-efetividade', permission: 'tabloideEfetividade' },
]

export function hasPermission(role, permission) {
  const access = PERMISSIONS[role]
  if (!access) return false
  if (permission === 'aiAccess') return Boolean(access.aiSales || access.aiLosses)
  return Boolean(access[permission])
}

export function canUseAnalysis(role, analysisType) {
  return hasPermission(role, analysisType === 'sales' ? 'aiSales' : 'aiLosses')
}

export function defaultRouteForRole(role) {
  if (role === 'prevencao') return '/perdas'
  if (role === 'atendimento') return '/cartazes'
  return '/eventos'
}

export function routePermission(pathname) {
  return ROUTE_PERMISSIONS.find(({ path }) => pathname === path || pathname.startsWith(`${path}/`))?.permission
}

export function canAccessRoute(role, pathname) {
  const permission = routePermission(pathname)
  return permission ? hasPermission(role, permission) : false
}
