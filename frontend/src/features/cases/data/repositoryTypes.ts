import type { CaseId, CaseManagementUpdate, ISODateTime, SupportCase } from '../types/SupportCase'

/** 'mine' = cases assigned to the signed-in user; 'team' = all cases the user may see as a leader. */
export type CaseScope = 'mine' | 'team'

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

/** Data access used by the pages. Methods are async so the Supabase adapter can replace the demo one. */
export type CasesRepository = {
  getCases(scope: CaseScope): Promise<SupportCase[]>
  getById(caseId: CaseId): Promise<SupportCase | undefined>
  /** Rejects with an Error (message safe to show) when the change could not be saved. */
  updateOperations(caseId: CaseId, updates: CaseManagementUpdate): Promise<UpdateResult | undefined>
  getRecentActivity(scope: CaseScope, limit?: number): Promise<ActivityItem[]>
  /** Management statuses (with their category) and error types. */
  getCatalogs(): Promise<CaseCatalogs>
  /** Root causes the analyst may pick for a case of that application (rule 6). */
  getRootCauses(application: { id?: string; name?: string }): Promise<RootCauseOption[]>
  /** Runs one quick action. Rejects with an Error (message safe to show) when a rule is not met. */
  runAction(caseId: CaseId, action: CaseAction): Promise<UpdateResult | undefined>
}
