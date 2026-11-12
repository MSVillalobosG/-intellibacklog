import type { IndicatorCase } from './repositoryTypes'

export type NamedCount = { name: string; count: number }

/** Every figure is null when the data needed to calculate it is missing: the page then shows "No disponible", never a made-up zero. */
export type AnalystIndicators = {
  total: number
  active: number
  pending: number
  escalated: number
  closed: number
  customerAffected: number
  outage: number
  escalatedToN3: number
  avgSolutionMinutes: number | null
  avgFirstResponseMinutes: number | null
  firstDeliveryPct: number | null
  /** How many cases each average is based on. */
  basis: { solution: number; firstResponse: number; firstDelivery: number }
  byApplication: NamedCount[]
  byErrorType: NamedCount[]
  byRootCauseGroup: NamedCount[]
}

const NONE = 'Sin registrar'

function countBy(cases: IndicatorCase[], pick: (c: IndicatorCase) => string | undefined): NamedCount[] {
  const map = new Map<string, number>()
  for (const c of cases) {
    const key = pick(c)?.trim() || NONE
    map.set(key, (map.get(key) ?? 0) + 1)
  }
  return [...map].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'es'))
}

const average = (values: number[]) => (values.length === 0 ? null : Math.round(values.reduce((sum, v) => sum + v, 0) / values.length))

/**
 * Calculates the analyst's indicators from their own cases.
 * - Solution time comes from the database (calendar minutes) and only counts closed cases that have it.
 * - First-response time needs both dates with a time; cases migrated with date-only values are skipped (no invented hours).
 * - First-delivery rate only counts closed cases where the answer was recorded.
 */
export function computeAnalystIndicators(cases: IndicatorCase[]): AnalystIndicators {
  const closed = cases.filter((c) => c.status === 'Cerrado')
  const open = cases.filter((c) => c.status !== 'Cerrado' && c.status !== 'Anulado')

  const solution = closed.flatMap((c) => (c.solutionMinutes === undefined ? [] : [c.solutionMinutes]))
  const firstResponse = cases.flatMap((c) => {
    if (c.dateOnly || !c.receivedAt || !c.firstResponseAt) return []
    const minutes = (Date.parse(c.firstResponseAt) - Date.parse(c.receivedAt)) / 60_000
    return Number.isFinite(minutes) && minutes >= 0 ? [minutes] : []
  })
  const delivery = closed.filter((c) => c.resolvedOnFirstDelivery !== undefined)

  return {
    total: cases.length,
    active: open.length,
    pending: cases.filter((c) => c.status === 'Pendiente de tercero').length,
    escalated: cases.filter((c) => c.status === 'Escalado').length,
    closed: closed.length,
    customerAffected: cases.filter((c) => c.customerAffected === true).length,
    outage: cases.filter((c) => c.causedOutage === true).length,
    escalatedToN3: cases.filter((c) => c.escalatedToN3 === true).length,
    avgSolutionMinutes: average(solution),
    avgFirstResponseMinutes: average(firstResponse),
    firstDeliveryPct: delivery.length === 0 ? null : Math.round((1000 * delivery.filter((c) => c.resolvedOnFirstDelivery).length) / delivery.length) / 10,
    basis: { solution: solution.length, firstResponse: firstResponse.length, firstDelivery: delivery.length },
    byApplication: countBy(cases, (c) => c.application),
    byErrorType: countBy(cases, (c) => c.errorType),
    byRootCauseGroup: countBy(closed, (c) => c.rootCauseGroup),
  }
}

/** 95 → "1 h 35 min"; 2900 → "2 d 0 h". */
export function formatDuration(minutes: number | null): string {
  if (minutes === null) return 'No disponible'
  if (minutes < 60) return `${minutes} min`
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ${minutes % 60} min`
  return `${Math.floor(minutes / 1440)} d ${Math.floor((minutes % 1440) / 60)} h`
}
