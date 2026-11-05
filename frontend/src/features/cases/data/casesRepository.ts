import {
  getAssignedCases as getDemoAssignedCases,
  updateCaseOperations as updateDemoCaseOperations,
} from './demoAssignedCasesRepository'
import { currentUser } from './currentAnalyst'
import { isSupabaseConfigured } from '../../../lib/supabase'
import { supabaseCasesRepository } from './supabaseCasesRepository'
import type { ActivityItem, CasesRepository } from './repositoryTypes'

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
