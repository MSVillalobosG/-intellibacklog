import { requireSupabase } from '../../../lib/supabase'
import { FIELD_LABELS, formatValue } from './caseFields'
import type { ActivityItem, CaseAction, CaseCatalogs, CasesRepository, RootCauseOption, StatusOption, UpdateResult } from './repositoryTypes'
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
  correction_applied: 'correctionApplied', provider_service_number: 'providerServiceNumber', root_cause_group: 'group', root_cause: 'description',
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
    applicationId: opt(row.application_id),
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
      dueDate: date(row.due_at ?? row.due_date), lastManagedAt: date(m.last_managed_at), lastProviderResponseAt: date(m.last_provider_response_at),
      escalatedToN3At: date(m.escalated_to_n3_at), receivedByN2At: date(m.received_by_n2_at),
      firstResponseByN2At: date(m.first_response_by_n2_at), closedAt: date(m.closed_at),
    },
    results: {
      solutionMinutes: m.solution_minutes == null ? undefined : Number(m.solution_minutes),
      outageMinutes: m.outage_minutes == null ? undefined : Number(m.outage_minutes),
      resolvedOnFirstDelivery: opt(m.resolved_on_first_delivery), causedOutage: opt(m.caused_outage), correctionApplied: opt(m.correction_applied),
    },
    rootCause: { id: opt(m.root_cause_id), group: opt(m.root_cause_group), description: opt(m.root_cause) },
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
const has = (source: object | undefined, key: string) => source !== undefined && key in source

type ChangeSet = { columns: Row; caseColumns: Row; note?: string; escalateToN3: boolean }

/**
 * Compares only the fields the form sent with the stored case. Editable fields become columns, the note and the
 * N3 escalation go through their own procedures, and fields the database calculates or imports are rejected if altered.
 */
function planChanges(before: SupportCase, updates: CaseManagementUpdate): ChangeSet {
  const op = updates.operations
  const prev = before.operations ?? {}
  const res = updates.results
  const prevRes = before.results ?? {}
  const columns: Row = {}
  const caseColumns: Row = {}
  const put = (target: Row, source: object | undefined, key: string, column: string, current: unknown) => {
    if (has(source, key)) {
      const next = (source as Row)[key]
      if (!same(next, current)) target[column] = next ?? null
    }
  }
  put(columns, op, 'currentManagementStatus', 'current_management_status', prev.currentManagementStatus)
  put(columns, op, 'errorType', 'error_type', prev.errorType)
  put(columns, op, 'customerAffected', 'customer_affected', prev.customerAffected)
  put(columns, op, 'priority', 'priority', prev.priority)
  put(columns, res, 'outageMinutes', 'outage_minutes', prevRes.outageMinutes)
  put(columns, res, 'resolvedOnFirstDelivery', 'resolved_on_first_delivery', prevRes.resolvedOnFirstDelivery)
  put(columns, res, 'causedOutage', 'caused_outage', prevRes.causedOutage)
  put(columns, res, 'correctionApplied', 'correction_applied', prevRes.correctionApplied)
  put(columns, updates.rootCause, 'id', 'root_cause_id', before.rootCause?.id)
  put(caseColumns, updates.identifiers, 'providerServiceNumber', 'provider_service_number', before.identifiers?.providerServiceNumber)

  const locked: string[] = []
  const lock = (source: object | undefined, key: string, label: string, current: unknown) => {
    if (has(source, key) && !same((source as Row)[key], current)) locked.push(label)
  }
  lock(op, 'providerName', 'Nombre del proveedor', prev.providerName)
  lock(op, 'caseStatus', 'Estado en Helpeople', prev.caseStatus)
  lock(res, 'solutionMinutes', 'Tiempo de solución', prevRes.solutionMinutes)
  lock(updates.dates, 'receivedByN2At', 'Fecha de recepción', before.dates?.receivedByN2At)
  lock(updates.dates, 'firstResponseByN2At', 'Fecha de primera respuesta', before.dates?.firstResponseByN2At)
  lock(updates.dates, 'lastProviderResponseAt', 'Fecha de respuesta del proveedor', before.dates?.lastProviderResponseAt)
  if (locked.length > 0) {
    throw new Error(`Estos campos los calcula o importa el sistema y no se pueden editar: ${locked.join(', ')}.`)
  }

  const note = has(op, 'observations') && op?.observations && !same(op.observations, prev.observations) ? op.observations : undefined
  return { columns, caseColumns, note, escalateToN3: op?.escalatedToN3 === true && prev.escalatedToN3 !== true }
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
    if (Object.keys(plan.caseColumns).length > 0) {
      const { data, error } = await client.from('cases').update(plan.caseColumns).eq('id', caseId).select('id')
      if (error) fail('No se pudieron guardar los cambios', error)
      if (!data || data.length === 0) throw new Error('No tienes permiso para modificar este caso.')
    }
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

  async getCatalogs(): Promise<CaseCatalogs> {
    const client = requireSupabase()
    const [statuses, types] = await Promise.all([
      client.from('management_statuses').select('name, category, is_closing').eq('is_active', true).order('sort_order'),
      client.from('error_types').select('name').eq('is_active', true).order('name'),
    ])
    if (statuses.error) fail('No se pudieron cargar los estados de gestión', statuses.error)
    if (types.error) fail('No se pudieron cargar los tipos de error', types.error)
    return {
      managementStatuses: (statuses.data as Row[]).map((r) => ({ name: r.name, category: r.category, isClosing: r.is_closing }) as StatusOption),
      errorTypes: (types.data as Row[]).map((r) => r.name as string),
    }
  },

  async getRootCauses(application): Promise<RootCauseOption[]> {
    if (!application.id) return []
    const client = requireSupabase()
    const { data, error } = await client.from('root_cause_catalog').select('id, code, group_name, final_cause')
      .eq('application_id', application.id).eq('is_active', true).order('code')
    if (error) fail('No se pudieron cargar las causas raíz', error)
    return (data as Row[]).map((r) => ({ id: r.id, code: r.code, group: r.group_name, label: r.final_cause }))
  },

  async runAction(caseId, action: CaseAction): Promise<UpdateResult | undefined> {
    const client = requireSupabase()
    const before = await this.getById(caseId)
    if (!before) return undefined
    switch (action.type) {
      case 'note': {
        const { error } = await client.rpc('add_case_note', { p_case_id: caseId, p_text: action.text })
        if (error) fail('No se pudo registrar la novedad', error)
        break
      }
      case 'status': {
        const { error } = await client.from('case_management').update({ current_management_status: action.status }).eq('case_id', caseId)
        if (error) fail('No se pudo cambiar el estado', error)
        break
      }
      case 'provider_escalation': {
        const ticket = await client.from('cases').update({ provider_service_number: action.ticket }).eq('id', caseId).select('id')
        if (ticket.error) fail('No se pudo registrar el ticket del proveedor', ticket.error)
        if (!ticket.data?.length) throw new Error('No tienes permiso para modificar este caso.')
        const { error } = await client.from('case_management').update({ current_management_status: 'Escalado Al Proveedor' }).eq('case_id', caseId)
        if (error) fail('No se pudo escalar al proveedor', error)
        break
      }
      case 'provider_response': {
        const { error } = await client.rpc('register_provider_response', { p_case_id: caseId })
        if (error) fail('No se pudo registrar la respuesta del proveedor', error)
        break
      }
      case 'n3': {
        const { error } = await client.rpc('escalate_to_n3', { p_case_id: caseId })
        if (error) fail('No se pudo escalar el caso a N3', error)
        break
      }
      case 'close': {
        const f = action.fields
        const { data, error } = await client.from('case_management').update({
          error_type: f.errorType, root_cause_id: f.rootCause.id, customer_affected: f.customerAffected, caused_outage: f.causedOutage,
          outage_minutes: f.causedOutage ? f.outageMinutes ?? null : null, correction_applied: f.correctionApplied,
          resolved_on_first_delivery: f.resolvedOnFirstDelivery, current_management_status: 'Cerrada',
        }).eq('case_id', caseId).select('case_id')
        if (error) fail('No se pudo cerrar el caso', error)
        if (!data?.length) throw new Error('No tienes permiso para cerrar este caso.')
        break
      }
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
