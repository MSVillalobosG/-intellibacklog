import { isActive } from './caseIndicators'
import type { SupportCase } from '../types/SupportCase'

/** Predefined inbox views. They are filters over the same assigned-cases list, not separate data sources. */
export type CaseViewId = 'todos' | 'pendientes' | 'escalados' | 'cerrados'

export const caseViews: { id: CaseViewId; label: string; title: string; description: string; matches: (c: SupportCase) => boolean }[] = [
  { id: 'todos', label: 'Mis casos asignados', title: 'Mis casos asignados', description: 'Todos los casos a tu cargo', matches: () => true },
  { id: 'pendientes', label: 'Casos pendientes', title: 'Casos pendientes', description: 'Casos activos a la espera de respuesta de un tercero', matches: (c) => isActive(c) && c.status === 'Pendiente de tercero' },
  { id: 'escalados', label: 'Casos escalados', title: 'Casos escalados', description: 'Casos marcados como escalados a N3', matches: (c) => c.operations?.escalatedToN3 === true },
  { id: 'cerrados', label: 'Resueltos y cerrados', title: 'Casos resueltos y cerrados', description: 'Casos con cierre o anulación registrados', matches: (c) => !isActive(c) },
]

export function parseView(value: string | null): CaseViewId {
  return caseViews.some((view) => view.id === value) ? (value as CaseViewId) : 'todos'
}

export function getView(id: CaseViewId) {
  return caseViews.find((view) => view.id === id) ?? caseViews[0]
}
