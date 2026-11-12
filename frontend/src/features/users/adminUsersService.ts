import { FunctionsHttpError } from '@supabase/supabase-js'
import { requireSupabase } from '../../lib/supabase'
import type { RoleCode } from '../auth/roles'

export type ManagedUser = {
  id: string
  username: string
  fullName: string
  email: string | null
  isActive: boolean
  role: RoleCode | null
  lastSignInAt: string | null
}

export type NewUser = { email: string; fullName: string; username: string; role: RoleCode; password: string }

/**
 * Privileged user operations run in the `admin-users` Edge Function (backend/supabase/functions/admin-users),
 * which re-checks that the caller is an active ADMIN. The browser never holds a privileged key.
 */
async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await requireSupabase().functions.invoke('admin-users', { body })
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const payload = await error.context.json().catch(() => null)
      throw new Error(payload?.error ?? 'La operación no se pudo completar.')
    }
    throw new Error('No se pudo conectar con el servicio de usuarios.')
  }
  return data as T
}

export const adminUsersService = {
  async list(): Promise<ManagedUser[]> {
    return (await call<{ users: ManagedUser[] }>({ action: 'list' })).users
  },
  create(user: NewUser) {
    return call<{ user: ManagedUser }>({ action: 'create', ...user })
  },
  updateProfile(id: string, fullName: string, username: string) {
    return call<{ ok: true }>({ action: 'update', id, fullName, username })
  },
  setActive(id: string, isActive: boolean) {
    return call<{ ok: true }>({ action: 'set_active', id, isActive })
  },
  setRole(id: string, role: RoleCode) {
    return call<{ ok: true }>({ action: 'set_role', id, role })
  },
}
