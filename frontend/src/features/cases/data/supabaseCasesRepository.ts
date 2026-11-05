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
    origin: { source: row.is_demo ? 'demo' : 'manual', sourceRecordId: row.id },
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

function fail(action: string, error: { message: string } | null): never {
  console.error(action, error)
  throw new Error(`${action}. Inténtalo de nuevo.`)
}

/** Maps the UI update to case_management columns. `undefined` clears the value (null). */
function toColumns(updates: CaseManagementUpdate): Row {
  const out: Row = {}
  const put = (source: object | undefined, map: Record<string, string>) => {
    if (!source) return
    for (const [key, column] of Object.entries(map)) {
      if (key in source) out[column] = (source as Row)[key] ?? null
    }
  }
  put(updates.operations, {
    providerName: 'provider_name', currentManagementStatus: 'current_management_status', caseStatus: 'case_status',
    errorType: 'error_type', observations: 'observations', customerAffected: 'customer_affected',
    escalatedToN3: 'escalated_to_n3', priority: 'priority',
  })
  put(updates.dates, {
    escalatedToN3At: 'escalated_to_n3_at', lastProviderResponseAt: 'last_provider_response_at',
    receivedByN2At: 'received_by_n2_at', firstResponseByN2At: 'first_response_by_n2_at',
  })
  put(updates.results, {
    solutionMinutes: 'solution_minutes', outageMinutes: 'outage_minutes', resolvedOnFirstDelivery: 'resolved_on_first_delivery',
    causedOutage: 'caused_outage', correctionApplied: 'correction_applied',
  })
  put(updates.rootCause, { group: 'root_cause_group', description: 'root_cause' })
  return out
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
    const { data, error } = await client.from('case_management').update(toColumns(updates)).eq('case_id', caseId).select('case_id')
    if (error) fail('No se pudieron guardar los cambios', error)
    // RLS hides the row when the user may not edit it: an update that touches nothing is a permission problem.
    if (!data || data.length === 0) throw new Error('No tienes permiso para modificar este caso.')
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
