import { requireSupabase } from '../../../lib/supabase'

export type RejectedCase = { id: string; request_id: string | null; subject: string | null; application: string | null; rejected_at: string; reject_reason: string | null }

/** Casos que el analista rechazó (no eran suyos). Solo los ve él: la base los oculta a todos los demás. */
export async function listRejectedCases(): Promise<RejectedCase[]> {
  const client = requireSupabase()
  const { data: auth } = await client.auth.getUser()
  if (!auth.user) throw new Error('Tu sesión expiró. Inicia sesión nuevamente.')
  const { data, error } = await client.from('cases').select('id, request_id, subject, application, rejected_at, reject_reason')
    .not('rejected_at', 'is', null).eq('rejected_by', auth.user.id).order('rejected_at', { ascending: false })
  if (error) throw new Error('No se pudieron cargar los casos rechazados. Inténtalo de nuevo.')
  return data as RejectedCase[]
}

/** Devuelve el caso a las bandejas del analista (si lo rechazó por error). */
export async function restoreRejectedCase(caseId: string): Promise<void> {
  const { error } = await requireSupabase().rpc('restore_rejected_case', { p_case_id: caseId })
  if (error) throw new Error(error.code === 'P0001' ? error.message : 'No se pudo restaurar el caso. Inténtalo de nuevo.')
}
