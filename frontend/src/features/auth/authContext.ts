import { createContext, useContext } from 'react'
import type { Permission, RoleCode } from './roles'

export type AuthUser = {
  id: string
  fullName: string
  username: string
  email: string
  roles: RoleCode[]
  permissions: Permission[]
}

export type AuthContextValue = {
  /** 'demo' = no Supabase credentials: local data, no login. 'supabase' = real authentication. */
  mode: 'demo' | 'supabase'
  status: 'loading' | 'authenticated' | 'unauthenticated'
  user: AuthUser | null
  /** Message explaining why the session ended (expired, deactivated account). */
  notice: string | null
  /** Resolves to an error message, or null on success. */
  signIn: (identifier: string, password: string) => Promise<string | null>
  signOut: () => Promise<void>
  can: (permission: Permission) => boolean
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth debe usarse dentro de AuthProvider.')
  return value
}
