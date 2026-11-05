import type { CaseId, CaseManagementUpdate, ISODateTime, SupportCase } from '../types/SupportCase'
import type { SortState } from './caseDisplay'
import type { CaseViewId } from './caseViews'

/** 'mine' = cases assigned to the signed-in user; 'team' = all cases the user may see as a leader. */
export type CaseScope = 'mine' | 'team'

/** Filters, order and page of an inbox; the repository applies them on the server. */
export type CaseQuery = {
  scope: CaseScope
  view: CaseViewId
  search: string
  status: string
  priority: string
  application: string
  due: NonNullable<SupportCase['dueStatus']> | ''
  sort: SortState
  page: number
  pageSize: number
}
export type CasePage = { rows: SupportCase[]; total: number }
/** Counters for the menu and the KPIs; they use the same filters as the inbox views. */
export type CaseSummary = { views: Record<CaseViewId, number>; overdue: number; dueSoon: number }

/** Filters for the traceability page. `from` and `to` are calendar days (YYYY-MM-DD, Bogotá). */
export type ActivityQuery = { scope: CaseScope; from: string; to: string; type: string; page: number; pageSize: number }
export type ActivityPage = { rows: ActivityItem[]; total: number }

export type UpdateResult = { supportCase: SupportCase; changed: boolean }

/** One audit entry together with the case it belongs to, for the traceability page. */
export type ActivityItem = {
  id: string
  at: ISODateTime
  actor: string
  caseId: CaseId
  requestId: string
  title: string
  detail?: string
  /** Event group (see ACTIVITY_TYPES). */
  type: string
}

export type StatusCategory = 'en_gestion' | 'pendiente_tercero' | 'escalado' | 'cerrado'
export type StatusOption = { name: string; category: StatusCategory; isClosing: boolean }
/** One entry of the root-cause catalog for a given application. */
export type RootCauseOption = { id: string; code: string; group: string; label: string }
export type CaseCatalogs = { managementStatuses: StatusOption[]; errorTypes: string[] }

/** Everything the closing assistant collects; the database validates it again. */
export type ClosureFields = {
  errorType: string
  rootCause: RootCauseOption
  customerAffected: boolean
  causedOutage: boolean
  outageMinutes?: number
  correctionApplied: boolean
  resolvedOnFirstDelivery: boolean
}

/** Quick actions of the case sheet. */
export type CaseAction =
  | { type: 'note'; text: string }
  | { type: 'status'; status: string }
  | { type: 'provider_escalation'; ticket: string }
  | { type: 'provider_response' }
  | { type: 'n3' }
  | { type: 'close'; fields: ClosureFields }
  /** Leader only: both need a reason (at least 5 characters). */
  | { type: 'reopen'; reason: string }
  | { type: 'void'; reason: string }

/** Data access used by the pages. Methods are async so the Supabase adapter can replace the demo one. */
export type CasesRepository = {
  getCases(scope: CaseScope): Promise<SupportCase[]>
  getById(caseId: CaseId): Promise<SupportCase | undefined>
  /** Rejects with an Error (message safe to show) when the change could not be saved. */
  updateOperations(caseId: CaseId, updates: CaseManagementUpdate): Promise<UpdateResult | undefined>
  getRecentActivity(scope: CaseScope, limit?: number): Promise<ActivityItem[]>
  /** One page of an inbox, filtered and sorted by the server. */
  queryCases(query: CaseQuery): Promise<CasePage>
  getSummary(scope: CaseScope): Promise<CaseSummary>
  /** Active applications for the inbox filter. */
  getApplications(): Promise<string[]>
  /** One page of the audit trail with date and event-type filters. */
  queryActivity(query: ActivityQuery): Promise<ActivityPage>
  /** Management statuses (with their category) and error types. */
  getCatalogs(): Promise<CaseCatalogs>
  /** Root causes the analyst may pick for a case of that application (rule 6). */
  getRootCauses(application: { id?: string; name?: string }): Promise<RootCauseOption[]>
  /** Runs one quick action. Rejects with an Error (message safe to show) when a rule is not met. */
  runAction(caseId: CaseId, action: CaseAction): Promise<UpdateResult | undefined>
}

/** Event groups offered in the traceability filter, mapped to the database event types. */
export const ACTIVITY_TYPES: { value: string; label: string; events: string[] }[] = [
  { value: 'novedad', label: 'Novedades', events: ['NOVELTY'] },
  { value: 'estado', label: 'Cambios de estado', events: ['STATUS_CHANGED'] },
  { value: 'escalamiento', label: 'Escalamientos y respuestas', events: ['ESCALATED', 'PROVIDER_ESCALATED', 'PROVIDER_RESPONSE'] },
  { value: 'cierre', label: 'Cierres, reaperturas y anulaciones', events: ['CASE_CLOSED', 'CASE_REOPENED', 'CASE_VOIDED'] },
  { value: 'asignacion', label: 'Asignaciones', events: ['CASE_CREATED', 'ASSIGNED', 'REASSIGNED'] },
  { value: 'otros', label: 'Otros cambios', events: ['PRIORITY_CHANGED', 'MANAGEMENT_UPDATED', 'DATES_UPDATED', 'RESULT_UPDATED', 'ROOT_CAUSE_UPDATED', 'FIELD_CHANGED', 'IMPORTED'] },
]

export const activityTypeOf = (eventType: string) => ACTIVITY_TYPES.find((group) => group.events.includes(eventType))?.value ?? 'otros'
