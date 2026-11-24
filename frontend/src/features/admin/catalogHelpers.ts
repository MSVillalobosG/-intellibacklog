import { useState } from 'react'

export const headSx = { '& th': { backgroundColor: '#1d4ed8', color: '#ffffff', fontWeight: 700, whiteSpace: 'nowrap' } }

/** Runs a change, shows its error (the database messages are already written for the user) and reloads the list. */
export function useAction(reload: () => void) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  async function run(change: () => Promise<unknown>) {
    setBusy(true); setError(null)
    try { await change(); reload(); return true } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo guardar. Inténtalo de nuevo.'); return false } finally { setBusy(false) }
  }
  return { error, busy, run }
}
