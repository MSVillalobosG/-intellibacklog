import type { SupportCase } from '../types/SupportCase'

export type SortKey = 'requestId' | 'subject' | 'application' | 'status' | 'priority' | 'lastManagedAt' | 'due'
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
    case 'due': return supportCase.dates?.dueDate ?? ''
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
