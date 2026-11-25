import {
  getAssignedCases as getDemoAssignedCases,
  loadLocalIngest,
  updateCaseOperations as updateDemoCaseOperations,
} from './demoAssignedCasesRepository'
import { currentUser } from './currentAnalyst'
import { isSupabaseConfigured } from '../../../lib/supabase'
import { supabaseCasesRepository } from './supabaseCasesRepository'
import { demoCatalogs, demoRootCauses } from './demoCatalogs'
import { dueSemaphore, missingForClosure } from './caseRules'
import { managementStatusOf, sortValue } from './caseDisplay'
import { caseViews, getView, matchesView } from './caseViews'
import type { CaseHistoryEvent, ISODateTime, SupportCase } from '../types/SupportCase'
import { type ActivityItem, type CaseAction, type CaseQuery, type CasesRepository, type IndicatorCase } from './repositoryTypes'

const withDue = (c: SupportCase): SupportCase => ({
  ...c, dueStatus: dueSemaphore(c.dates?.dueDate, new Date(), c.status === 'Cerrado' || c.status === 'Anulado'), slaStatus: c.slaStatus ?? 'sin_dato',
})

/** Event group of a demo history entry (the demo history does not store the database event type). */
function demoActivityType(event: CaseHistoryEvent): string {
  if (event.note) return 'novedad'
  const change = event.changes?.[0]
  if (change?.field === 'currentManagementStatus') return change.to === 'Cerrada' ? 'cierre' : 'estado'
  if (['escalatedToN3', 'escalatedToN3At', 'lastProviderResponseAt', 'providerServiceNumber', 'providerName'].includes(change?.field ?? '')) return 'escalamiento'
  return 'otros'
}

const dayOf = (iso: string) => new Date(Date.parse(iso) - 5 * 3_600_000).toISOString().slice(0, 10)

/** Demo adapter: in-memory records persisted in this browser's localStorage (not a real database). */
const demoCasesRepository: CasesRepository = {
  async getCases() {
    await loadLocalIngest()
    return getDemoAssignedCases().map((supportCase) => ({ ...supportCase, history: supportCase.history ?? [] }))
  },

  async getById(caseId) {
    return (await this.getCases('mine')).find((supportCase) => supportCase.id === caseId)
  },

  async updateOperations(caseId, updates) {
    return updateDemoCaseOperations(caseId, updates, currentUser.name)
  },

  async queryCases(query: CaseQuery) {
    const view = getView(query.view)
    const term = query.search.trim().toLocaleLowerCase()
    const matching = (await this.getCases('mine')).map(withDue).filter((c) =>
      matchesView(view, c)
      && (!term || [c.identifiers?.requestId, c.application, c.subject, c.originalRequest?.affectedUser].some((v) => v?.toLocaleLowerCase().includes(term)))
      && (!query.status || managementStatusOf(c) === query.status)
      && (!query.priority || c.operations?.priority === query.priority)
      && (!query.application || c.application === query.application)
      && (!query.due || c.slaStatus === query.due)
      && (!query.provider || c.operations?.providerName === query.provider)
      && (query.follow !== 'n3' || c.operations?.escalatedToN3 === true)
      && (query.follow !== 'stale' || query.staleDays === undefined || !c.dates?.lastManagedAt || Date.parse(c.dates.lastManagedAt) < Date.now() - query.staleDays * 86_400_000))
    const factor = query.sort.direction === 'asc' ? 1 : -1
    matching.sort((a, b) => {
      const left = sortValue(a, query.sort.key)
      const right = sortValue(b, query.sort.key)
      return (typeof left === 'number' && typeof right === 'number' ? left - right : String(left).localeCompare(String(right), 'es', { numeric: true })) * factor
    })
    const from = query.page * query.pageSize
    return { rows: matching.slice(from, from + query.pageSize), total: matching.length }
  },

  async getSummary() {
    const cases = (await this.getCases('mine')).map(withDue)
    return {
      views: Object.fromEntries(caseViews.map((view) => [view.id, cases.filter((c) => matchesView(view, c)).length])) as Record<(typeof caseViews)[number]['id'], number>,
      slaNoCumple: cases.filter((c) => c.status !== 'Cerrado' && c.status !== 'Anulado' && c.slaStatus === 'no_cumple').length,
      slaCumple: cases.filter((c) => c.status !== 'Cerrado' && c.status !== 'Anulado' && c.slaStatus === 'cumple').length,
      withSla: cases.filter((c) => c.status !== 'Cerrado' && c.status !== 'Anulado' && c.slaStatus !== 'sin_dato').length,
    }
  },

  async getApplications() {
    return [...new Set((await this.getCases('mine')).flatMap((c) => (c.application ? [c.application] : [])))].sort()
  },

  async getProviders() {
    return [...new Set((await this.getCases('mine')).flatMap((c) => (c.operations?.providerName ? [c.operations.providerName] : [])))].sort()
  },

  /** Demo value: the same default as the database parameter days_without_management. */
  async getStaleDays() {
    return 5
  },

  async getIndicatorSource() {
    return (await this.getCases('mine')).map((c): IndicatorCase => ({
      status: c.status, application: c.application, errorType: c.operations?.errorType, rootCauseGroup: c.rootCause?.group,
      customerAffected: c.operations?.customerAffected, causedOutage: c.results?.causedOutage, escalatedToN3: c.operations?.escalatedToN3,
      solutionMinutes: c.results?.solutionMinutes, resolvedOnFirstDelivery: c.results?.resolvedOnFirstDelivery,
      receivedAt: c.dates?.receivedByN2At, firstResponseAt: c.dates?.firstResponseByN2At,
    }))
  },

  async queryActivity(query) {
    const all = await this.getRecentActivity(query.scope, 10_000)
    const rows = all.filter((item) => (!query.from || dayOf(item.at) >= query.from) && (!query.to || dayOf(item.at) <= query.to)
      && (!query.type || item.type === query.type))
    const from = query.page * query.pageSize
    return { rows: rows.slice(from, from + query.pageSize), total: rows.length }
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
      case 'provider_escalation':
        return updateDemoCaseOperations(caseId, {
          identifiers: { providerServiceNumber: action.ticket },
          operations: { currentManagementStatus: 'Escalado Al Proveedor', ...(action.info ? { observations: `Escalamiento al proveedor: ${action.info}` } : {}) },
        }, actor)
      case 'provider_response': return updateDemoCaseOperations(caseId, { dates: { lastProviderResponseAt: now }, operations: { observations: `Respuesta del proveedor: ${action.text}` } }, actor)
      case 'n3': return updateDemoCaseOperations(caseId, { operations: { escalatedToN3: true }, dates: { escalatedToN3At: now } }, actor)
      case 'reopen':
      case 'void':
        throw new Error('Reabrir y anular solo están disponibles para el líder con la base de datos conectada.')
      case 'reject':
        throw new Error('Rechazar un caso solo está disponible con la base de datos conectada.')
      case 'close': {
        const f = action.fields
        const missing = missingForClosure({ ...f, rootCauseId: f.rootCause.id })
        if (missing.length > 0) throw new Error(`No se puede cerrar el caso. Falta: ${missing.join(', ')}.`)
        return updateDemoCaseOperations(caseId, {
          operations: { currentManagementStatus: 'Cerrada', errorType: f.errorType, customerAffected: f.customerAffected },
          results: { causedOutage: f.causedOutage, ...(f.outageMinutes !== undefined ? { outageMinutes: f.outageMinutes } : {}), correctionApplied: f.correctionApplied, resolvedOnFirstDelivery: f.resolvedOnFirstDelivery },
          rootCause: { id: f.rootCause.id, group: f.rootCause.group, description: f.rootCause.label },
        }, actor)
      }
    }
  },

  async getRecentActivity(_scope, limit = 200) {
    const items: ActivityItem[] = (await this.getCases('mine')).flatMap((supportCase) =>
      (supportCase.history ?? []).map((event) => ({
        id: event.id, at: event.at, actor: event.actor, caseId: supportCase.id,
        requestId: supportCase.identifiers?.requestId ?? supportCase.id, title: event.title, type: demoActivityType(event),
        detail: event.note ?? event.changes?.map((change) => `${change.from} → ${change.to}`).join('; '),
      })),
    )
    return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit)
  },
}

/** Supabase when the public credentials are configured; otherwise the local demo. */
export const casesRepository: CasesRepository = isSupabaseConfigured ? supabaseCasesRepository : demoCasesRepository
