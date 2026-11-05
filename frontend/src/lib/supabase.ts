import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

/** True when the project's public credentials are configured. Otherwise the app runs in local demo mode. */
export const isSupabaseConfigured = Boolean(url && publishableKey)

/**
 * Browser client. It only ever holds the public (publishable/anon) key; what each user can read or write
 * is decided by Row Level Security in the database, not by this client.
 */
export const supabase = isSupabaseConfigured ? createClient(url!, publishableKey!) : null

export function requireSupabase() {
  if (!supabase) throw new Error('Supabase no está configurado.')
  return supabase
}
