import { createBrowserRouter, Navigate, Route, RouterProvider, Routes } from 'react-router-dom'
import AdminLayout from './layouts/AdminLayout'
import AssignedCasesPage from './features/cases/pages/AssignedCasesPage'
import CaseDetailPage from './features/cases/pages/CaseDetailPage'
import TraceabilityPage from './features/cases/pages/TraceabilityPage'
import RejectedCasesPage from './features/cases/pages/RejectedCasesPage'
import AnalystIndicatorsPage from './features/cases/pages/AnalystIndicatorsPage'
import { AuthProvider } from './features/auth/AuthProvider'
import LoginPage from './features/auth/LoginPage'
import ProfilePage from './features/auth/ProfilePage'
import { HomeRedirect, RequireAuth, RequirePermission } from './features/auth/RequireAuth'
import DashboardPage from './features/leader/DashboardPage'
import FullViewPage from './features/leader/FullViewPage'
import ImportsPage from './features/leader/ImportsPage'
import Sn1LoadPage from './features/leader/Sn1LoadPage'
import InconsistenciesPage from './features/leader/InconsistenciesPage'
import CatalogsPage from './features/admin/CatalogsPage'
import ParametersPage from './features/admin/ParametersPage'
import UsersPage from './features/users/UsersPage'

function AppRoutes() {
  return (
      <AuthProvider>
        <Routes>
          <Route path="login" element={<LoginPage />} />
          <Route element={<RequireAuth />}>
            <Route element={<AdminLayout />}>
              <Route index element={<HomeRedirect><AssignedCasesPage /></HomeRedirect>} />
              <Route element={<RequirePermission permissions={['cases.read.own', 'cases.read.team']} />}>
                <Route path="cases/:caseId" element={<CaseDetailPage />} />
              </Route>
              <Route element={<RequirePermission permissions={['audit.read.own', 'audit.read.team']} />}>
                <Route path="activity" element={<TraceabilityPage />} />
              </Route>
              <Route element={<RequirePermission permissions={['cases.read.own']} />}>
                <Route path="my-indicators" element={<AnalystIndicatorsPage />} />
                <Route path="rejected" element={<RejectedCasesPage />} />
              </Route>
              <Route element={<RequirePermission permissions={['cases.read.team']} />}>
                <Route path="dashboard" element={<DashboardPage />} />
                <Route path="full" element={<FullViewPage />} />
                <Route path="inconsistencies" element={<InconsistenciesPage />} />
              </Route>
              <Route element={<RequirePermission permissions={['root_causes.create']} />}>
                <Route path="root-causes" element={<CatalogsPage />} />
              </Route>
              <Route element={<RequirePermission permissions={['cases.import']} />}>
                <Route path="imports" element={<ImportsPage />} />
                <Route path="imports/sn1" element={<Sn1LoadPage />} />
              </Route>
              <Route element={<RequirePermission permissions={['users.manage']} />}>
                <Route path="admin/users" element={<UsersPage />} />
              </Route>
              <Route element={<RequirePermission permissions={['catalogs.manage']} />}>
                <Route path="admin/catalogs" element={<CatalogsPage />} />
              </Route>
              <Route element={<RequirePermission permissions={['parameters.manage']} />}>
                <Route path="admin/parameters" element={<ParametersPage />} />
              </Route>
              <Route path="profile" element={<ProfilePage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Route>
        </Routes>
      </AuthProvider>
  )
}

// A data router (one catch-all route that renders the routes above) is what lets the case sheet block navigation with unsaved edits.
const router = createBrowserRouter([{ path: '*', element: <AppRoutes /> }])

function App() {
  return <RouterProvider router={router} />
}

export default App
