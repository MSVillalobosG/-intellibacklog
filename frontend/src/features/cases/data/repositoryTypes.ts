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

/** Data access used by the pages. Methods are async so the Supabase adapter can replace the demo one. */
export type CasesRepository = {
  getCases(scope: CaseScope): Promise<SupportCase[]>
  getById(caseId: CaseId): Promise<SupportCase | undefined>
  /** Rejects with an Error (message safe to show) when the change could not be saved. */
  updateOperations(caseId: CaseId, updates: CaseManagementUpdate): Promise<UpdateResult | undefined>
  getRecentActivity(scope: CaseScope, limit?: number): Promise<ActivityItem[]>
}
