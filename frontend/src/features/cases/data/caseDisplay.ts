import type { SupportCase } from '../types/SupportCase'

export type SortKey = 'requestId' | 'subject' | 'application' | 'status' | 'priority' | 'lastManagedAt' | 'due' | 'closedAt' | 'provider'
export type SortState = { key: SortKey; direction: 'asc' | 'desc' }

const priorityRank: Record<string, number> = { Alta: 3, Media: 2, Baja: 1 }

export function managementStatusOf(supportCase: SupportCase): string {
  return supportCase.operations?.currentManagementStatus || supportCase.status
}

export function formatDay(value?: string): string {
  if (!value) return '—'
  const [year, month, day] = value.slice(0, 10).split('-')
  return `${day}/${month}/${year}`
}

export function sortValue(supportCase: SupportCase, key: SortKey): string | number {
  switch (key) {
    case 'requestId': return supportCase.identifiers?.requestId ?? ''
    case 'subject': return supportCase.subject ?? ''
    case 'application': return supportCase.application ?? ''
    case 'status': return managementStatusOf(supportCase)
    case 'priority': return priorityRank[supportCase.operations?.priority ?? ''] ?? 0
    case 'lastManagedAt': return supportCase.dates?.lastManagedAt ?? ''
    case 'due': return supportCase.slaStatus ?? 'sin_dato'
    case 'closedAt': return supportCase.dates?.closedAt ?? ''
    case 'provider': return supportCase.operations?.providerName ?? ''
  }
}

/** Date or date-time in Bogotá time; a date-only value never gets an invented time. */
export function formatDateTime(value?: string): string {
  if (!value) return 'No disponible'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  const day = date.toLocaleDateString('es-CO', { timeZone: 'America/Bogota' })
  return value.includes('T')
    ? `${day} ${date.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Bogota' })}`
    : day
}

export const yesNo = (value?: boolean) => (value === undefined ? '—' : value ? 'Sí' : 'No')

/** Whole days elapsed since a date or date-time ("Hoy", "3 d"); "—" when there is no date. Date-only values count whole days. */
export function elapsedDays(value?: string, now: Date = new Date()): string {
  if (!value) return '—'
  const start = Date.parse(value)
  if (Number.isNaN(start)) return '—'
  const days = Math.floor((now.getTime() - start) / 86_400_000)
  return days < 0 ? '—' : days === 0 ? 'Hoy' : `${days} d`
}

/** Minutes as "45 min", "2 h 5 min" or "3 d 4 h"; "—" when unknown. */
export function minutesLabel(minutes?: number): string {
  if (minutes === undefined) return '—'
  if (minutes < 60) return `${minutes} min`
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ${Math.round(minutes % 60)} min`
  return `${Math.floor(minutes / 1440)} d ${Math.floor((minutes % 1440) / 60)} h`
}
