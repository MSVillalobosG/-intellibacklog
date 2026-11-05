import { requireSupabase } from '../../../lib/supabase'
import { FIELD_LABELS, formatValue } from './caseFields'
import type { ActivityItem, CasesRepository, UpdateResult } from './repositoryTypes'
import type {
  CaseDateValue, CaseHistoryEvent, CaseManagementUpdate, ISODateTime, SupportCase,
} from '../types/SupportCase'

// PostgREST rows are untyped here (no generated database types yet); every field is mapped explicitly below.
type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

const CASE_SELECT = '*, owner:profiles!cases_owner_id_fkey(full_name), case_management(*)'

/** DB column -> camelCase field used by the UI history (same vocabulary as the demo). */
const COLUMN_TO_FIELD: Record<string, string> = {
  provider_name: 'providerName', current_management_status: 'currentManagementStatus', case_status: 'caseStatus',
  error_type: 'errorType', observations: 'observations', customer_affected: 'customerAffected',
  escalated_to_n3: 'escalatedToN3', priority: 'priority', escalated_to_n3_at: 'escalatedToN3At',
  last_provider_response_at: 'lastProviderResponseAt', received_by_n2_at: 'receivedByN2At',
  first_response_by_n2_at: 'firstResponseByN2At', solution_minutes: 'solutionMinutes', outage_minutes: 'outageMinutes',
  resolved_on_first_delivery: 'resolvedOnFirstDelivery', caused_outage: 'causedOutage',
  correction_applied: 'correctionApplied', root_cause_group: 'group', root_cause: 'description',
}

const ORIGIN_SOURCE: Record<string, NonNullable<SupportCase['origin']>['source']> = {
  demo: 'demo', manual: 'manual', correo: 'outlook', migracion: 'excel', importacion_helpeople: 'excel',
}

const opt = <T,>(value: T | null | undefined): T | undefined => value ?? undefined
const date = (value: unknown) => (value ?? undefined) as CaseDateValue | undefined

function mapCase(row: Row, history?: CaseHistoryEvent[]): SupportCase {
  const m: Row = (Array.isArray(row.case_management) ? row.case_management[0] : row.case_management) ?? {}
  return {
    id: row.id,
    identifiers: { requestId: opt(row.request_id), providerServiceNumber: opt(row.provider_service_number) },
    application: opt(row.application),
    subject: opt(row.subject),
    status: row.status,
    originalRequest: {
      emailSubject: opt(row.email_subject), assignedRecipient: opt(row.assigned_recipient), affectedUser: opt(row.affected_user),
      location: opt(row.location), phone: opt(row.phone), description: opt(row.description),
      relatedRequestIds: row.related_request_ids?.length ? row.related_request_ids : undefined,
    },
    operations: {
      owner: opt(row.owner?.full_name), ownerId: opt(row.owner_id), providerName: opt(m.provider_name),
      currentManagementStatus: opt(m.current_management_status), caseStatus: opt(m.case_status),
      observations: opt(m.observations), errorType: opt(m.error_type), customerAffected: opt(m.customer_affected),
      escalatedToN3: opt(m.escalated_to_n3), priority: opt(m.priority),
    },
    dates: {
      dueDate: date(row.due_date), lastManagedAt: date(m.last_managed_at), lastProviderResponseAt: date(m.last_provider_response_at),
      escalatedToN3At: date(m.escalated_to_n3_at), receivedByN2At: date(m.received_by_n2_at),
      firstResponseByN2At: date(m.first_response_by_n2_at), closedAt: date(m.closed_at),
    },
    results: {
      solutionMinutes: m.solution_minutes == null ? undefined : Number(m.solution_minutes),
      outageMinutes: m.outage_minutes == null ? undefined : Number(m.outage_minutes),
      resolvedOnFirstDelivery: opt(m.resolved_on_first_delivery), causedOutage: opt(m.caused_outage), correctionApplied: opt(m.correction_applied),
    },
    rootCause: { group: opt(m.root_cause_group), description: opt(m.root_cause) },
    origin: { source: ORIGIN_SOURCE[row.origin as string] ?? 'manual', sourceRecordId: row.id },
    history,
  }
}

function parseRaw(value: string | null): unknown {
  if (value === 'true') return true
  if (value === 'false') return false
  return value
}

function mapEvent(row: Row): CaseHistoryEvent {
  const base = { id: String(row.id), at: row.created_at as ISODateTime, actor: row.actor_name as string }
  if (row.event_type === 'NOVELTY') return { ...base, title: row.description, note: row.new_value ?? 'Sin registrar' }
  if (!row.field) return { ...base, title: row.description }
  const field = row.field === 'owner' ? 'owner' : COLUMN_TO_FIELD[row.field] ?? row.field
  return {
    ...base,
    title: row.description,
    changes: [{
      field,
      label: FIELD_LABELS[field] ?? row.field_label ?? field,
      from: formatValue(field, parseRaw(row.old_value)),
      to: formatValue(field, parseRaw(row.new_value)),
    }],
  }
}

function fail(action: string, error: { message: string; code?: string } | null): never {
  console.error(action, error)
  // Errors raised by the database rules (P0001) already carry a clear Spanish message: show it as is.
  if (error?.code === 'P0001') throw new Error(error.message)
  throw new Error(`${action}. Inténtalo de nuevo.`)
}

const same = (a: unknown, b: unknown) => (a ?? null) === (b ?? null)

type ChangeSet = { columns: Row; note?: string; escalateToN3: boolean }

/**
 * Compares the submitted form with the stored case. Editable fields become case_management columns, the note and the
 * N3 escalation go through their own procedures, and fields the database calculates or imports are rejected if altered.
 */
function planChanges(before: SupportCase, updates: CaseManagementUpdate): ChangeSet {
  const op = updates.operations ?? {}
  const prev = before.operations ?? {}
  const columns: Row = {}
  const put = (column: string, next: unknown, current: unknown) => { if (!same(next, current)) columns[column] = next ?? null }
  put('current_management_status', op.currentManagementStatus, prev.currentManagementStatus)
  put('error_type', op.errorType, prev.errorType)
  put('customer_affected', op.customerAffected, prev.customerAffected)
  put('priority', op.priority, prev.priority)
  const res = updates.results ?? {}
  const prevRes = before.results ?? {}
  put('outage_minutes', res.outageMinutes, prevRes.outageMinutes)
  put('resolved_on_first_delivery', res.resolvedOnFirstDelivery, prevRes.resolvedOnFirstDelivery)
  put('caused_outage', res.causedOutage, prevRes.causedOutage)
  put('correction_applied', res.correctionApplied, prevRes.correctionApplied)

  const locked: string[] = []
  const lock = (label: string, next: unknown, current: unknown) => { if (!same(next, current)) locked.push(label) }
  lock('Nombre del proveedor', op.providerName, prev.providerName)
  lock('Estado en Helpeople', op.caseStatus, prev.caseStatus)
  lock('Tiempo de solución', res.solutionMinutes, prevRes.solutionMinutes)
  lock('Causa raíz (se elige del catálogo)', updates.rootCause?.description, before.rootCause?.description)
  lock('Grupo de causa raíz', updates.rootCause?.group, before.rootCause?.group)
  const dates = updates.dates ?? {}
  const prevDates = before.dates ?? {}
  lock('Fecha de respuesta del proveedor', dates.lastProviderResponseAt, prevDates.lastProviderResponseAt)
  lock('Fecha de recepción', dates.receivedByN2At, prevDates.receivedByN2At)
  lock('Fecha de primera respuesta', dates.firstResponseByN2At, prevDates.firstResponseByN2At)
  if (prev.escalatedToN3 === true && op.escalatedToN3 === false) locked.push('Escalamiento a N3 (no se revierte)')
  if (locked.length > 0) {
    throw new Error(`Estos campos los calcula o importa el sistema y no se pueden editar: ${locked.join(', ')}.`)
  }

  const note = op.observations && !same(op.observations, prev.observations) ? op.observations : undefined
  return { columns, note, escalateToN3: op.escalatedToN3 === true && prev.escalatedToN3 !== true }
}

export const supabaseCasesRepository: CasesRepository = {
  async getCases(scope) {
    const client = requireSupabase()
    let query = client.from('cases').select(CASE_SELECT).order('created_at', { ascending: false })
    if (scope === 'mine') {
      const { data } = await client.auth.getUser()
      if (!data.user) throw new Error('Tu sesión expiró. Inicia sesión nuevamente.')
      query = query.eq('owner_id', data.user.id)
    }
    const { data, error } = await query
    if (error) fail('No se pudieron cargar los casos', error)
    return (data as Row[]).map((row) => mapCase(row))
  },

  async getById(caseId) {
    const client = requireSupabase()
    const { data, error } = await client.from('cases').select(CASE_SELECT).eq('id', caseId).maybeSingle()
    if (error) fail('No se pudo cargar el caso', error)
    if (!data) return undefined
    const { data: audit, error: auditError } = await client
      .from('case_audit_log').select('*').eq('case_id', caseId).order('created_at').order('id')
    if (auditError) fail('No se pudo cargar el historial del caso', auditError)
    return mapCase(data as Row, (audit as Row[]).map(mapEvent))
  },

  async updateOperations(caseId, updates): Promise<UpdateResult | undefined> {
    const client = requireSupabase()
    const before = await this.getById(caseId)
    if (!before) return undefined
    const plan = planChanges(before, updates)
    if (Object.keys(plan.columns).length > 0) {
      const { data, error } = await client.from('case_management').update(plan.columns).eq('case_id', caseId).select('case_id')
      if (error) fail('No se pudieron guardar los cambios', error)
      // RLS hides the row when the user may not edit it: an update that touches nothing is a permission problem.
      if (!data || data.length === 0) throw new Error('No tienes permiso para modificar este caso.')
    }
    if (plan.escalateToN3) {
      const { error } = await client.rpc('escalate_to_n3', { p_case_id: caseId })
      if (error) fail('No se pudo escalar el caso a N3', error)
    }
    if (plan.note) {
      const { error } = await client.rpc('add_case_note', { p_case_id: caseId, p_text: plan.note })
      if (error) fail('No se pudo registrar la novedad', error)
    }
    const after = await this.getById(caseId)
    if (!after) return undefined
    return { supportCase: after, changed: (after.history?.length ?? 0) > (before.history?.length ?? 0) }
  },

  async getRecentActivity(scope, limit = 200) {
    const client = requireSupabase()
    let query = client
      .from('case_audit_log').select('*, cases!inner(request_id, owner_id)').order('created_at', { ascending: false }).order('id', { ascending: false }).limit(limit)
    if (scope === 'mine') {
      const { data } = await client.auth.getUser()
      if (!data.user) throw new Error('Tu sesión expiró. Inicia sesión nuevamente.')
      query = query.eq('cases.owner_id', data.user.id)
    }
    const { data, error } = await query
    if (error) fail('No se pudo cargar la trazabilidad', error)
    return (data as Row[]).map((row) => {
      const event = mapEvent(row)
      return {
        id: event.id, at: event.at, actor: event.actor, caseId: row.case_id, requestId: row.cases.request_id, title: event.title,
        detail: event.note ?? event.changes?.map((change) => `${change.from} → ${change.to}`).join('; '),
      } satisfies ActivityItem
    })
  },
}
