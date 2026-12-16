import { Suspense, lazy } from 'react'
import { Navigate, Outlet, Route, Routes } from 'react-router-dom'
import AppShell from './components/AppShell'

const DailyPage = lazy(() => import('./pages/DailyPage'))
const MonthlyPage = lazy(() => import('./pages/MonthlyPage'))
const EventsPage = lazy(() => import('./pages/EventsPage'))
const TempoRealPage = lazy(() => import('./pages/TempoRealPage'))
const VendaSetorPage = lazy(() => import('./pages/VendaSetorPage'))
const TicketMedioPage = lazy(() => import('./pages/TicketMedioPage'))
const CurvaAbcPage = lazy(() => import('./pages/CurvaAbcPage'))
const TabloidEfetividadePage = lazy(() => import('./pages/TabloidEfetividadePage'))
const LossesPage = lazy(() => import('./pages/LossesPage'))
const PerdasAlertasPage = lazy(() => import('./pages/PerdasAlertasPage'))
const StoreIntelligencePage = lazy(() => import('./pages/StoreIntelligencePage'))
const OpportunityRadarPage = lazy(() => import('./pages/OpportunityRadarPage'))
const SalesDiagnosisPage = lazy(() => import('./pages/SalesDiagnosisPage'))
const ConsultorVendasPage = lazy(() => import('./pages/ConsultorVendasPage'))
const LossParetoPage = lazy(() => import('./pages/LossParetoPage'))
const DataHealthPage = lazy(() => import('./pages/DataHealthPage'))
const ActionPlansPage = lazy(() => import('./pages/ActionPlansPage'))
const ProductLossHistoryPage = lazy(() => import('./pages/ProductLossHistoryPage'))
const CartazesPage = lazy(() => import('./pages/CartazesPage'))
const EtiquetasPage = lazy(() => import('./pages/EtiquetasPage'))
const CartazesLayoutAdminPage = lazy(() => import('./pages/CartazesLayoutAdminPage'))
const AiAnalysisPage = lazy(() => import('./pages/AiAnalysisPage'))
const SettingsPage = lazy(() => import('./pages/SettingsPage'))
const TabloidPage = lazy(() => import('./pages/TabloidPage'))
const LoginPage = lazy(() => import('./pages/LoginPage'))
const PosterVisualQaPage = lazy(() => import('./pages/PosterVisualQaPage'))
import { AuthProvider, useAuth } from './auth/AuthProvider'
import ProtectedRoute from './auth/ProtectedRoute'
import { defaultRouteForRole } from './auth/permissions'

function ProtectedShell() {
  return (
    <ProtectedRoute>
      <AppShell><Outlet /></AppShell>
    </ProtectedRoute>
  )
}

function RoleHome() {
  const { role } = useAuth()
  return <Navigate to={defaultRouteForRole(role)} replace />
}

const visualQaEnabled = import.meta.env.VITE_VISUAL_QA === '1'

export default function App() {
  return (
    <AuthProvider>
      <Suspense fallback={<div className="page" role="status">Carregando módulo...</div>}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        {visualQaEnabled ? <Route path="/visual-qa/cartazes" element={<PosterVisualQaPage />} /> : null}
        {visualQaEnabled ? <Route path="/visual-qa/etiquetas" element={<div className="app-shell"><main className="main-area" style={{marginLeft: 0}}><EtiquetasPage visualQa /></main></div>} /> : null}
        <Route element={<ProtectedShell />}>
          <Route path="/" element={<RoleHome />} />
          <Route path="/diaria" element={<ProtectedRoute permission="vendaDiaria"><DailyPage /></ProtectedRoute>} />
          <Route path="/mensal" element={<ProtectedRoute permission="vendaMensal"><MonthlyPage /></ProtectedRoute>} />
          <Route path="/fechamento-mensal" element={<ProtectedRoute permission="fechamentoMensal"><MonthlyPage monthlyClose /></ProtectedRoute>} />
          <Route path="/eventos" element={<ProtectedRoute permission="eventos"><EventsPage /></ProtectedRoute>} />
          <Route path="/tempo-real" element={<ProtectedRoute permission="vendaTempoReal"><TempoRealPage /></ProtectedRoute>} />
          <Route path="/venda-setor" element={<ProtectedRoute permission="vendaSetor"><VendaSetorPage /></ProtectedRoute>} />
          <Route path="/ticket-medio" element={<ProtectedRoute permission="ticketMedio"><TicketMedioPage /></ProtectedRoute>} />
          <Route path="/curva-abc" element={<ProtectedRoute permission="curvaAbc"><CurvaAbcPage /></ProtectedRoute>} />
          <Route path="/tabloide-efetividade" element={<ProtectedRoute permission="tabloideEfetividade"><TabloidEfetividadePage /></ProtectedRoute>} />
          <Route path="/perdas" element={<ProtectedRoute permission="perdas"><LossesPage /></ProtectedRoute>} />
          <Route path="/perdas-alertas" element={<ProtectedRoute permission="perdas"><PerdasAlertasPage /></ProtectedRoute>} />
          <Route path="/radar" element={<ProtectedRoute permission="radarOportunidades"><OpportunityRadarPage /></ProtectedRoute>} />
          <Route path="/consultor-vendas" element={<ProtectedRoute permission="consultorVendas"><ConsultorVendasPage /></ProtectedRoute>} />
          <Route path="/diagnostico-vendas" element={<ProtectedRoute permission="diagnosticoVendas"><SalesDiagnosisPage /></ProtectedRoute>} />
          <Route path="/pareto-perdas" element={<ProtectedRoute permission="paretoPerdas"><LossParetoPage /></ProtectedRoute>} />
          <Route path="/comparativo" element={<ProtectedRoute permission="comparativoLojas"><StoreIntelligencePage /></ProtectedRoute>} />
          <Route path="/analise-ia" element={<ProtectedRoute permission="aiAccess"><AiAnalysisPage /></ProtectedRoute>} />
          <Route path="/etiquetas" element={<ProtectedRoute permission="cartazes"><EtiquetasPage /></ProtectedRoute>} />
          <Route path="/cartazes" element={<ProtectedRoute permission="cartazes"><CartazesPage /></ProtectedRoute>} />
          <Route path="/cartazes/admin-layout" element={<ProtectedRoute permission="cartazesAdmin"><CartazesLayoutAdminPage /></ProtectedRoute>} />
          <Route path="/configuracoes" element={<ProtectedRoute permission="configuracoes"><SettingsPage /></ProtectedRoute>} />
          <Route path="/historico-produtos" element={<ProtectedRoute permission="historicoProdutos"><ProductLossHistoryPage /></ProtectedRoute>} />
          <Route path="/planos-acao" element={<ProtectedRoute permission="planosAcao"><ActionPlansPage /></ProtectedRoute>} />
          <Route path="/saude-dados" element={<ProtectedRoute permission="saudeDados"><DataHealthPage /></ProtectedRoute>} />
          <Route path="/tabloide" element={<ProtectedRoute permission="tabloide"><TabloidPage /></ProtectedRoute>} />
          <Route path="*" element={<RoleHome />} />
        </Route>
      </Routes>
      </Suspense>
    </AuthProvider>
  )
}
