import { CircularProgress, Box } from '@mui/material'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from './authContext'
import type { Permission } from './roles'

/** Redirects to the login screen when there is no session. */
export function RequireAuth() {
  const { status } = useAuth()
  const location = useLocation()
  if (status === 'loading') {
    return <Box className="flex min-h-screen items-center justify-center bg-canvas" role="status" aria-label="Cargando sesión"><CircularProgress /></Box>
  }
  if (status === 'unauthenticated') return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  return <Outlet />
}

/** Route guard by permission (UI only; the database enforces the real access). */
export function RequirePermission({ permissions }: { permissions: Permission[] }) {
  const { can } = useAuth()
  // "/" redirects each role to a screen it can use, so this cannot loop.
  return permissions.some(can) ? <Outlet /> : <Navigate to="/" replace />
}

/** Sends each role to a screen it can use: admins have no case inbox by default. */
export function HomeRedirect({ children }: { children: React.ReactNode }) {
  const { can } = useAuth()
  if (can('cases.read.own') || can('cases.read.team')) return <>{children}</>
  return <Navigate to={can('users.manage') ? '/admin/users' : '/profile'} replace />
}
