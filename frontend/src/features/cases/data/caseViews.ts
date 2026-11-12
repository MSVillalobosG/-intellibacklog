import type { SupportCase } from '../types/SupportCase'

/** Predefined inbox views. Each one is a filter over the list status, which follows the management status category. */
export type CaseViewId = 'todos' | 'pendientes' | 'escalados' | 'cerrados'

export type CaseView = { id: CaseViewId; label: string; title: string; description: string; statuses: SupportCase['status'][] }

/** Management-status categories (catalog) that belong to each inbox; the status filter only offers those. */
export const viewCategories: Record<CaseViewId, string[]> = {
  todos: ['en_gestion'], pendientes: ['pendiente_tercero'], escalados: ['escalado'], cerrados: ['cerrado'],
}

/** Extra "seguimiento" filter of each inbox. «Sin gestión reciente» uses the parameter days_without_management. */
export const viewFollowOptions: Record<CaseViewId, { value: 'stale' | 'n3'; label: string }[]> = {
  todos: [],
  pendientes: [{ value: 'stale', label: 'Sin gestión reciente' }, { value: 'n3', label: 'Pendiente de N3' }],
  escalados: [{ value: 'n3', label: 'Escalados a N3' }, { value: 'stale', label: 'Sin gestión reciente' }],
  cerrados: [],
}

export const caseViews: CaseView[] = [
  { id: 'todos', label: 'Mis casos asignados', title: 'Mis casos asignados', description: 'Casos en diagnóstico o recién asignados', statuses: ['Asignado', 'En gestión'] },
  { id: 'pendientes', label: 'Casos pendientes', title: 'Casos pendientes', description: 'Casos a la espera de respuesta de un tercero', statuses: ['Pendiente de tercero'] },
  { id: 'escalados', label: 'Casos escalados', title: 'Casos escalados', description: 'Casos escalados al proveedor o al administrador', statuses: ['Escalado'] },
  { id: 'cerrados', label: 'Resueltos y cerrados', title: 'Casos resueltos y cerrados', description: 'Casos con cierre o anulación registrados', statuses: ['Cerrado', 'Anulado'] },
]

export const matchesView = (view: CaseView, supportCase: SupportCase) => view.statuses.includes(supportCase.status)

export function parseView(value: string | null): CaseViewId {
  return caseViews.some((view) => view.id === value) ? (value as CaseViewId) : 'todos'
}

export function getView(id: CaseViewId) {
  return caseViews.find((view) => view.id === id) ?? caseViews[0]
}
