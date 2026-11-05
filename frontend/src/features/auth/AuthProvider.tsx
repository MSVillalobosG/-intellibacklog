import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabase } from '../../lib/supabase'
import { currentUser as demoUser } from '../cases/data/currentAnalyst'
import { AuthContext, type AuthContextValue, type AuthUser } from './authContext'
import { isRoleCode, type Permission } from './roles'

const DEMO_USER: AuthUser = {
  id: 'demo-user',
  fullName: demoUser.name,
  username: 'analista.demo',
  email: '',
  roles: ['ANALYST_N2'],
  permissions: ['cases.read.own', 'cases.manage.own', 'audit.read.own'],
}

type LoadResult = { user: AuthUser } | { error: string }

/** Reads the profile and roles/permissions of the signed-in user. Access to these rows is decided by RLS. */
async function loadAuthUser(authUser: User): Promise<LoadResult> {
  const client = supabase!
  const { data: profile, error } = await client
    .from('profiles').select('id, username, full_name, email, is_active').eq('id', authUser.id).maybeSingle()
  if (error) return { error: 'No se pudo cargar tu perfil. Inténtalo de nuevo.' }
  if (!profile) return { error: 'Tu cuenta no tiene un perfil configurado. Contacta al administrador.' }
  if (!profile.is_active) return { error: 'Tu cuenta está desactivada. Contacta al administrador.' }

  const { data: roleRows, error: rolesError } = await client
    .from('user_roles').select('roles(code, role_permissions(permission))').eq('user_id', authUser.id)
  if (rolesError) return { error: 'No se pudieron cargar tus permisos. Inténtalo de nuevo.' }

  const roles = new Set<AuthUser['roles'][number]>()
  const permissions = new Set<Permission>()
  for (const row of (roleRows ?? []) as unknown as { roles: { code: string; role_permissions: { permission: string }[] } | null }[]) {
    if (!row.roles || !isRoleCode(row.roles.code)) continue
    roles.add(row.roles.code)
    for (const item of row.roles.role_permissions) permissions.add(item.permission as Permission)
  }
  if (roles.size === 0) return { error: 'Tu cuenta no tiene un rol asignado. Contacta al administrador.' }

  return {
    user: {
      id: profile.id, fullName: profile.full_name, username: profile.username, email: profile.email ?? authUser.email ?? '',
      roles: [...roles], permissions: [...permissions],
    },
  }
}

function describeSignInError(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'Correo o contraseña incorrectos.'
  if (/banned|disabled/i.test(message)) return 'Tu cuenta está desactivada. Contacta al administrador.'
  if (/rate limit|too many/i.test(message)) return 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.'
  if (/fetch|network/i.test(message)) return 'No se pudo conectar con el servidor. Revisa tu conexión.'
  return 'No se pudo iniciar sesión. Inténtalo de nuevo.'
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<Pick<AuthContextValue, 'status' | 'user' | 'notice'>>(
    isSupabaseConfigured
      ? { status: 'loading', user: null, notice: null }
      : { status: 'authenticated', user: DEMO_USER, notice: null },
  )
  const manualSignOut = useRef(false)

  const endSession = useCallback(async (notice: string) => {
    await supabase?.auth.signOut()
    setState({ status: 'unauthenticated', user: null, notice })
  }, [])

  useEffect(() => {
    if (!supabase) return
    let active = true

    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return
      if (!data.session) return setState({ status: 'unauthenticated', user: null, notice: null })
      const result = await loadAuthUser(data.session.user)
      if (!active) return
      if ('error' in result) await endSession(result.error)
      else setState({ status: 'authenticated', user: result.user, notice: null })
    })

    // SIGNED_OUT also fires when the refresh token expires or the account is banned.
    const { data: subscription } = supabase.auth.onAuthStateChange((event) => {
      if (event !== 'SIGNED_OUT') return
      const manual = manualSignOut.current
      manualSignOut.current = false
      setState((current) => ({
        status: 'unauthenticated',
        user: null,
        notice: manual || current.status !== 'authenticated' ? current.notice : 'Tu sesión expiró. Inicia sesión nuevamente.',
      }))
    })
    return () => { active = false; subscription.subscription.unsubscribe() }
  }, [endSession])

  const signIn = useCallback(async (identifier: string, password: string) => {
    if (!supabase) return 'Supabase no está configurado.'
    // Phase 2: accept a username by resolving it server-side (e.g. an Edge Function that signs in and returns the session),
    // so e-mail addresses are never exposed to the browser. For now only e-mail is supported.
    if (!identifier.includes('@')) return 'Por ahora el acceso es con correo electrónico.'
    const { data, error } = await supabase.auth.signInWithPassword({ email: identifier.trim(), password })
    if (error || !data.user) return describeSignInError(error?.message ?? '')
    const result = await loadAuthUser(data.user)
    if ('error' in result) {
      manualSignOut.current = true
      await supabase.auth.signOut()
      return result.error
    }
    setState({ status: 'authenticated', user: result.user, notice: null })
    return null
  }, [])

  const signOut = useCallback(async () => {
    manualSignOut.current = true
    await supabase?.auth.signOut()
    setState({ status: 'unauthenticated', user: null, notice: null })
  }, [])

  const value = useMemo<AuthContextValue>(() => ({
    mode: isSupabaseConfigured ? 'supabase' : 'demo',
    ...state,
    signIn,
    signOut,
    can: (permission) => state.user?.permissions.includes(permission) ?? false,
  }), [state, signIn, signOut])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
