import {
  getAssignedCases as getDemoAssignedCases,
  updateCaseOperations as updateDemoCaseOperations,
} from './demoAssignedCasesRepository'
import { currentUser } from './currentAnalyst'
import { isSupabaseConfigured } from '../../../lib/supabase'
import { supabaseCasesRepository } from './supabaseCasesRepository'
import { demoCatalogs, demoRootCauses } from './demoCatalogs'
import { missingForClosure } from './caseRules'
import type { ISODateTime } from '../types/SupportCase'
import type { ActivityItem, CaseAction, CasesRepository } from './repositoryTypes'

/** Demo adapter: in-memory records persisted in this browser's localStorage (not a real database). */
const demoCasesRepository: CasesRepository = {
  async getCases() {
    return getDemoAssignedCases().map((supportCase) => ({ ...supportCase, history: supportCase.history ?? [] }))
  },

  async getById(caseId) {
    return (await this.getCases('mine')).find((supportCase) => supportCase.id === caseId)
  },

  async updateOperations(caseId, updates) {
    return updateDemoCaseOperations(caseId, updates, currentUser.name)
  },

  async getCatalogs() {
    return demoCatalogs
  },

  async getRootCauses() {
    return demoRootCauses
  },

  async runAction(caseId, action: CaseAction) {
    const now = new Date().toISOString() as ISODateTime
    const actor = currentUser.name
    switch (action.type) {
      case 'note': return updateDemoCaseOperations(caseId, { operations: { observations: action.text } }, actor)
      case 'status': return updateDemoCaseOperations(caseId, { operations: { currentManagementStatus: action.status } }, actor)
      case 'provider_escalation':
        return updateDemoCaseOperations(caseId, { identifiers: { providerServiceNumber: action.ticket }, operations: { currentManagementStatus: 'Escalado Al Proveedor' } }, actor)
      case 'provider_response': return updateDemoCaseOperations(caseId, { dates: { lastProviderResponseAt: now } }, actor)
      case 'n3': return updateDemoCaseOperations(caseId, { operations: { escalatedToN3: true }, dates: { escalatedToN3At: now } }, actor)
      case 'close': {
        const f = action.fields
        const missing = missingForClosure({ ...f, rootCauseId: f.rootCause.id })
        if (missing.length > 0) throw new Error(`No se puede cerrar el caso. Falta: ${missing.join(', ')}.`)
        return updateDemoCaseOperations(caseId, {
          operations: { currentManagementStatus: 'Cerrada', errorType: f.errorType, customerAffected: f.customerAffected },
          results: { causedOutage: f.causedOutage, outageMinutes: f.causedOutage ? f.outageMinutes : undefined, correctionApplied: f.correctionApplied, resolvedOnFirstDelivery: f.resolvedOnFirstDelivery },
          rootCause: { id: f.rootCause.id, group: f.rootCause.group, description: f.rootCause.label },
        }, actor)
      }
    }
  },

  async getRecentActivity(_scope, limit = 200) {
    const items: ActivityItem[] = (await this.getCases('mine')).flatMap((supportCase) =>
      (supportCase.history ?? []).map((event) => ({
        id: event.id, at: event.at, actor: event.actor, caseId: supportCase.id,
        requestId: supportCase.identifiers?.requestId ?? supportCase.id, title: event.title,
        detail: event.note ?? event.changes?.map((change) => `${change.from} → ${change.to}`).join('; '),
      })),
    )
    return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit)
  },
}

/** Supabase when the public credentials are configured; otherwise the local demo. */
export const casesRepository: CasesRepository = isSupabaseConfigured ? supabaseCasesRepository : demoCasesRepository
