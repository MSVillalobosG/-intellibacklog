/** Business rules that the UI mirrors for a good experience. The database enforces them as well (see the Phase 1 migration). */

export type ClosureDraft = {
  errorType?: string
  rootCauseId?: string
  customerAffected?: boolean
  causedOutage?: boolean
  outageMinutes?: number
  correctionApplied?: boolean
  resolvedOnFirstDelivery?: boolean
}

export type ClosureRequirement = { key: keyof ClosureDraft; label: string; missing: boolean }

/** Rule 5: what a case needs before it can be closed. `missing` tells the closing assistant what is still empty. */
export function closureRequirements(draft: ClosureDraft): ClosureRequirement[] {
  const unset = (value: unknown) => value === undefined || value === null || value === ''
  const list: ClosureRequirement[] = [
    { key: 'errorType', label: 'Tipo de error', missing: unset(draft.errorType) },
    { key: 'rootCauseId', label: 'Causa raíz', missing: unset(draft.rootCauseId) },
    { key: 'customerAffected', label: '¿Afectó al cliente?', missing: unset(draft.customerAffected) },
    { key: 'causedOutage', label: '¿Causó indisponibilidad?', missing: unset(draft.causedOutage) },
  ]
  if (draft.causedOutage) {
    list.push({ key: 'outageMinutes', label: 'Minutos de indisponibilidad', missing: unset(draft.outageMinutes) || (draft.outageMinutes ?? 0) < 0 })
  }
  list.push(
    { key: 'correctionApplied', label: '¿Requirió corrección?', missing: unset(draft.correctionApplied) },
    { key: 'resolvedOnFirstDelivery', label: '¿Resultó en primera entrega?', missing: unset(draft.resolvedOnFirstDelivery) },
  )
  return list
}

export const missingForClosure = (draft: ClosureDraft): string[] => closureRequirements(draft).filter((r) => r.missing).map((r) => r.label)

export const SLA_LABELS = { cumple: 'Cumple', no_cumple: 'No cumple', sin_dato: 'Sin dato de SLA' } as const

/** SLA de un caso desde cases.sla_met (true / false / sin dato). */
export const slaFrom = (met: unknown): 'cumple' | 'no_cumple' | 'sin_dato' => (met === true ? 'cumple' : met === false ? 'no_cumple' : 'sin_dato')

export type DueSemaphore = 'vencido' | 'hoy' | 'dos_dias' | 'al_dia' | 'sin_fecha'

export const DUE_LABELS: Record<DueSemaphore, string> = {
  vencido: 'Vencido', hoy: 'Vence hoy', dos_dias: 'Vence en 2 días', al_dia: 'Al día', sin_fecha: 'Sin fecha de vencimiento',
}

const BOGOTA_OFFSET_MS = -5 * 60 * 60 * 1000

/** Calendar day in Bogotá (UTC-5, no daylight saving) for a date-only or date-time value. */
function bogotaDay(value: string): number {
  const date = value.includes('T') ? new Date(Date.parse(value) + BOGOTA_OFFSET_MS) : new Date(`${value}T00:00:00Z`)
  return Math.floor(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) / 86_400_000)
}

/**
 * Rule 10: overdue, due today, due within 2 days, on time. A date-only value is due that whole day;
 * a date-time is overdue once that moment has passed. Closed cases have no deadline status.
 */
export function dueSemaphore(due: string | undefined, now: Date = new Date(), closed = false): DueSemaphore {
  if (!due || closed) return 'sin_fecha'
  if (due.includes('T') && Date.parse(due) < now.getTime()) return 'vencido'
  const days = bogotaDay(due) - bogotaDay(now.toISOString())
  if (days < 0) return 'vencido'
  if (days === 0) return 'hoy'
  if (days <= 2) return 'dos_dias'
  return 'al_dia'
}

/** Rule 17: solution time in calendar minutes (the business-hours mode is a pending parameter). */
export function solutionMinutes(receivedAt?: string, closedAt?: string): number | undefined {
  if (!receivedAt || !closedAt) return undefined
  const minutes = (Date.parse(closedAt) - Date.parse(receivedAt)) / 60_000
  return Number.isFinite(minutes) ? Math.max(0, Math.round(minutes)) : undefined
}
