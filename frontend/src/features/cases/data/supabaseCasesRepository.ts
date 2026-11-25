import { slaFrom } from './caseRules'
import { requireSupabase } from '../../../lib/supabase'
import { FIELD_LABELS, formatValue } from './caseFields'
import type { SortKey } from './caseDisplay'
import { caseViews, getView } from './caseViews'
import {
  ACTIVITY_TYPES, activityTypeOf, type ActivityItem, type ActivityPage, type ActivityQuery, type CaseAction, type CaseCatalogs, type CasePage,
  type CaseQuery, type CaseScope, type CaseSummary, type CasesRepository, type IndicatorCase, type RootCauseOption, type StatusOption, type UpdateResult,
} from './repositoryTypes'
import type {
  CaseDateValue, CaseHistoryEvent, CaseManagementUpdate, ISODateTime, Sn1Info, SupportCase,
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

/** Migrated dates that had no time are stored at 00:00 Bogotá; those cases carry the flag and show only the day (no invented time). */
function dateOf(value: unknown, dateOnly: boolean): CaseDateValue | undefined {
  if (dateOnly && typeof value === 'string') {
    const at = new Date(value)
    if (!Number.isNaN(at.getTime()) && at.getUTCHours() === 5 && at.getUTCMinutes() === 0 && at.getUTCSeconds() === 0) return at.toISOString().slice(0, 10) as CaseDateValue
  }
  return date(value)
}

/** Row of helpeople_requests (Base SN1) -> read-only data of the case. Each value keeps its own meaning: nothing is merged with N2 data. */
function mapSn1(row: Row | null | undefined): Sn1Info | undefined {
  if (!row) return undefined
  return {
    orderStatus: opt(row.order_status), startedAt: date(row.started_at), closedAt: date(row.closed_at),
    slaCompliance: opt(row.sla_compliance), filedBy: opt(row.filed_by), responsibleName: opt(row.responsible_name),
  }
}

function mapCase(row: Row, history?: CaseHistoryEvent[], sn1?: Sn1Info): SupportCase {
  const dateOnly = Array.isArray(row.migration_flags) && row.migration_flags.includes('fechas_sin_hora')
  const m: Row = (Array.isArray(row.case_management) ? row.case_management[0] : row.case_management) ?? {}
  return {
    id: row.id,
    identifiers: { requestId: opt(row.request_id), providerServiceNumber: opt(row.provider_service_number), orderNumber: opt(row.order_number) },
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
      owner: opt(row.owner?.full_name), ownerId: opt(row.owner_id), legacyOwner: opt(row.legacy_owner), emailOwnerName: opt(row.email_owner_name),
      providerName: opt(m.provider_name),
      currentManagementStatus: opt(m.current_management_status), caseStatus: opt(m.case_status),
      observations: opt(m.observations), errorType: opt(m.error_type), customerAffected: opt(m.customer_affected),
      escalatedToN3: opt(m.escalated_to_n3), priority: opt(m.priority),
    },
    dates: {
      dueDate: date(row.due_at ?? row.due_date), lastManagedAt: dateOf(m.last_managed_at, dateOnly), lastProviderResponseAt: dateOf(m.last_provider_response_at, dateOnly),
      escalatedToN3At: dateOf(m.escalated_to_n3_at, dateOnly), receivedByN2At: dateOf(m.received_by_n2_at, dateOnly),
      firstResponseByN2At: dateOf(m.first_response_by_n2_at, dateOnly), closedAt: dateOf(m.closed_at, dateOnly),
    },
    results: {
      solutionMinutes: m.solution_minutes == null ? undefined : Number(m.solution_minutes),
      outageMinutes: m.outage_minutes == null ? undefined : Number(m.outage_minutes),
      resolvedOnFirstDelivery: opt(m.resolved_on_first_delivery), causedOutage: opt(m.caused_outage), correctionApplied: opt(m.correction_applied),
    },
    rootCause: { id: opt(m.root_cause_id), group: opt(m.root_cause_group), description: opt(m.root_cause) },
    origin: { source: ORIGIN_SOURCE[row.origin as string] ?? 'manual', sourceRecordId: row.id, flags: Array.isArray(row.migration_flags) ? row.migration_flags : undefined },
    slaStatus: slaFrom(row.sla_met),
    emailMsgPath: opt(row.email_msg_path),
    history,
    sn1,
  }
}

/** One row of the flat `case_list` view, enough for the inbox table and the context panel. */
function mapListRow(row: Row): SupportCase {
  return {
    id: row.id,
    identifiers: { requestId: opt(row.request_id), providerServiceNumber: opt(row.provider_service_number) },
    application: opt(row.application), applicationId: opt(row.application_id), subject: opt(row.subject), status: row.status,
    dueStatus: opt(row.due_status), slaStatus: opt(row.sla_status),
    originalRequest: { affectedUser: opt(row.affected_user) },
    operations: {
      owner: opt(row.owner_name), ownerId: opt(row.owner_id), priority: opt(row.priority), currentManagementStatus: opt(row.management_status),
      caseStatus: opt(row.helpeople_status), providerName: opt(row.provider_name), escalatedToN3: opt(row.escalated_to_n3),
    },
    dates: { dueDate: date(row.due_eff), lastManagedAt: date(row.last_managed_at), closedAt: date(row.closed_at), receivedByN2At: date(row.received_at) },
    origin: { source: ORIGIN_SOURCE[row.origin as string] ?? 'manual', sourceRecordId: row.id },
    sn1: row.sn1_status == null ? undefined : { orderStatus: opt(row.sn1_status) },
  }
}

/** Columns of case_full that the specialized inboxes (pending, escalated, closed) show on top of case_list. */
const FULL_EXTRAS = 'id, observations, error_type, root_cause_group, root_cause, last_provider_response_at, escalated_to_n3_at, first_response_by_n2_at, solution_minutes, resolved_on_first_delivery, caused_outage, outage_minutes, correction_applied, customer_affected, migration_flags'

/** Merges the extra case_full columns into a list row (dates keep their precision: no time is invented). */
function withExtras(base: SupportCase, row: Row | undefined): SupportCase {
  if (!row) return base
  const dateOnly = Array.isArray(row.migration_flags) && row.migration_flags.includes('fechas_sin_hora')
  return {
    ...base,
    operations: { ...base.operations, observations: opt(row.observations), errorType: opt(row.error_type), customerAffected: opt(row.customer_affected) },
    dates: {
      ...base.dates,
      lastProviderResponseAt: dateOf(row.last_provider_response_at, dateOnly), escalatedToN3At: dateOf(row.escalated_to_n3_at, dateOnly),
      firstResponseByN2At: dateOf(row.first_response_by_n2_at, dateOnly),
    },
    results: {
      solutionMinutes: row.solution_minutes == null ? undefined : Number(row.solution_minutes),
      outageMinutes: row.outage_minutes == null ? undefined : Number(row.outage_minutes),
      resolvedOnFirstDelivery: opt(row.resolved_on_first_delivery), causedOutage: opt(row.caused_outage), correctionApplied: opt(row.correction_applied),
    },
    rootCause: { group: opt(row.root_cause_group), description: opt(row.root_cause) },
  }
}

const SORT_COLUMN: Record<SortKey, string> = {
  closedAt: 'closed_at', provider: 'provider_name',
  requestId: 'request_id', subject: 'subject', application: 'application', status: 'management_status',
  priority: 'priority_rank', lastManagedAt: 'last_managed_at', due: 'sla_status',
}

/** Characters that PostgREST treats as filter syntax; they never matter for a text search. */
const searchTerm = (value: string) => value.replace(/[,()*%\\:]/g, ' ').replace(/\s+/g, ' ').trim()

async function currentUserId(): Promise<string> {
  const { data } = await requireSupabase().auth.getUser()
  if (!data.user) throw new Error('Tu sesión expiró. Inicia sesión nuevamente.')
  return data.user.id
}

/** Calendar day (Bogotá) as the start of that day, or of the next one when `endOfDay`, as a timestamp with offset. */
function bogotaDayStart(day: string, endOfDay = false): string {
  const next = new Date(`${day}T00:00:00Z`)
  if (endOfDay) next.setUTCDate(next.getUTCDate() + 1)
  return `${next.toISOString().slice(0, 10)}T00:00:00-05:00`
}

function parseRaw(value: string | null): unknown {
  if (value === 'true') return true
  if (value === 'false') return false
  return value
}

function mapEvent(row: Row): CaseHistoryEvent {
  const base = { id: String(row.id), at: row.created_at as ISODateTime, actor: row.actor_name as string, type: row.event_type as string }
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

function toActivityItem(row: Row): ActivityItem {
  const event = mapEvent(row)
  return {
    id: event.id, at: event.at, actor: event.actor, caseId: row.case_id, requestId: row.cases.request_id, title: event.title,
    detail: event.note ?? event.changes?.map((change) => `${change.from} → ${change.to}`).join('; '), type: activityTypeOf(row.event_type),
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
export function planChanges(before: SupportCase, updates: CaseManagementUpdate): ChangeSet {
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
  // ESTADO CASO is managed by N2 (the database validates it against the catalog). ESTADO of Base SN1 is never written from here.
  put(columns, op, 'caseStatus', 'case_status', prev.caseStatus)
  put(columns, op, 'errorType', 'error_type', prev.errorType)
  put(columns, op, 'customerAffected', 'customer_affected', prev.customerAffected)
  put(columns, op, 'priority', 'priority', prev.priority)
  // Outage minutes are never cleared by omission: switching «¿Causó indisponibilidad?» to No keeps the recorded value.
  if (res?.outageMinutes !== undefined) put(columns, res, 'outageMinutes', 'outage_minutes', prevRes.outageMinutes)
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
    // Base SN1 data (read-only). ESTADO (order_status) is a different datum from ESTADO CASO (case_management.case_status): they are
    // never merged. RLS only returns the SN1 row of a case the user can already see; with no row the values stay undefined.
    const { data: source } = await client.from('helpeople_requests')
      .select('order_status, started_at, closed_at, sla_compliance, filed_by, responsible_name').eq('request_id', (data as Row).request_id).maybeSingle()
    return mapCase(data as Row, (audit as Row[]).map(mapEvent), mapSn1(source as Row | null))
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

  async queryCases(query: CaseQuery): Promise<CasePage> {
    const client = requireSupabase()
    const view = getView(query.view)
    let request = client.from('case_list').select('*', { count: 'exact' }).in('status', view.statuses)
    if (query.scope === 'mine') request = request.eq('owner_id', await currentUserId())
    const term = searchTerm(query.search)
    if (term) {
      request = request.or(['request_id', 'subject', 'application', 'affected_user'].map((column) => `${column}.ilike.*${term}*`).join(','))
    }
    if (query.status) request = request.eq('management_status', query.status)
    if (query.priority) request = request.eq('priority', query.priority)
    if (query.application) request = request.eq('application', query.application)
    if (query.due) request = request.eq('sla_status', query.due)
    if (query.provider) request = request.eq('provider_name', query.provider)
    if (query.follow === 'n3') request = request.eq('escalated_to_n3', true)
    if (query.follow === 'stale' && query.staleDays !== undefined) {
      const limit = new Date(Date.now() - query.staleDays * 86_400_000).toISOString()
      request = request.or(`last_managed_at.is.null,last_managed_at.lt.${limit}`)
    }
    const ascending = query.sort.direction === 'asc'
    request = request.order(SORT_COLUMN[query.sort.key], { ascending, nullsFirst: false })
    if (query.sort.key !== 'requestId') request = request.order('request_id', { ascending: true })
    const from = query.page * query.pageSize
    const { data, count, error } = await request.range(from, from + query.pageSize - 1)
    if (error) fail('No se pudieron cargar los casos', error)
    const rows = (data as Row[]).map(mapListRow)
    // Second query for the page's ids only: the extra columns live in case_full (same RLS as the inbox).
    // Large pages (the Excel export reads ids 500 at a time) skip it: the export reads case_full itself and the URL would grow too long.
    const ids = query.pageSize > 100 ? [] : rows.map((r) => r.id)
    const { data: extras, error: extrasError } = ids.length === 0 ? { data: [], error: null } : await client.from('case_full').select(FULL_EXTRAS).in('id', ids)
    if (extrasError) fail('No se pudieron cargar los datos de la bandeja', extrasError)
    const byId = new Map((extras as Row[]).map((r) => [r.id as string, r]))
    return { rows: rows.map((r) => withExtras(r, byId.get(r.id))), total: count ?? 0 }
  },

  async getSummary(scope: CaseScope): Promise<CaseSummary> {
    const client = requireSupabase()
    const owner = scope === 'mine' ? await currentUserId() : undefined
    const count = async (apply: (q: ReturnType<typeof base>) => ReturnType<typeof base>) => {
      const { count: total, error } = await apply(base())
      if (error) fail('No se pudieron cargar los indicadores', error)
      return total ?? 0
    }
    const base = () => {
      const q = client.from('case_list').select('id', { count: 'exact', head: true })
      return owner ? q.eq('owner_id', owner) : q
    }
    const open = (q: ReturnType<typeof base>) => q.in('status', ['Asignado', 'En gestión', 'Pendiente de tercero', 'Escalado'])
    const [views, slaNoCumple, slaCumple, withSla] = await Promise.all([
      Promise.all(caseViews.map((view) => count((q) => q.in('status', view.statuses)))),
      count((q) => open(q).eq('sla_status', 'no_cumple')),
      count((q) => open(q).eq('sla_status', 'cumple')),
      count((q) => open(q).neq('sla_status', 'sin_dato')),
    ])
    return { views: Object.fromEntries(caseViews.map((view, index) => [view.id, views[index]])) as CaseSummary['views'], slaNoCumple, slaCumple, withSla }
  },

  async getApplications(): Promise<string[]> {
    const { data, error } = await requireSupabase().from('applications').select('name').eq('is_active', true).order('name')
    if (error) fail('No se pudieron cargar las aplicaciones', error)
    return (data as Row[]).map((row) => row.name as string)
  },

  async getProviders(): Promise<string[]> {
    const { data, error } = await requireSupabase().from('providers').select('name').eq('is_active', true).order('name')
    if (error) fail('No se pudieron cargar los proveedores', error)
    return (data as Row[]).map((row) => row.name as string)
  },

  async getStaleDays(): Promise<number | undefined> {
    const { data, error } = await requireSupabase().from('app_parameters').select('value').eq('key', 'days_without_management').maybeSingle()
    if (error) fail('No se pudo cargar el parámetro de días sin gestión', error)
    const days = Number(data?.value)
    return Number.isInteger(days) && days > 0 ? days : undefined
  },

  async getIndicatorSource(): Promise<IndicatorCase[]> {
    const client = requireSupabase()
    const owner = await currentUserId()
    const columns = 'status, application, error_type, root_cause_group, customer_affected, caused_outage, escalated_to_n3, solution_minutes, resolved_on_first_delivery, received_by_n2_at, first_response_by_n2_at, migration_flags'
    const out: IndicatorCase[] = []
    // PostgREST returns at most 1,000 rows per request: read in pages until one comes back short.
    for (let from = 0; ; from += 1000) {
      const { data, error } = await client.from('case_full').select(columns).eq('owner_id', owner).is('voided_at', null)
        .order('id').range(from, from + 999)
      if (error) fail('No se pudieron cargar los indicadores', error)
      for (const r of data as Row[]) {
        out.push({
          status: r.status, application: opt(r.application), errorType: opt(r.error_type), rootCauseGroup: opt(r.root_cause_group),
          customerAffected: opt(r.customer_affected), causedOutage: opt(r.caused_outage), escalatedToN3: opt(r.escalated_to_n3),
          solutionMinutes: r.solution_minutes == null ? undefined : Number(r.solution_minutes), resolvedOnFirstDelivery: opt(r.resolved_on_first_delivery),
          receivedAt: opt(r.received_by_n2_at), firstResponseAt: opt(r.first_response_by_n2_at),
          dateOnly: Array.isArray(r.migration_flags) && r.migration_flags.includes('fechas_sin_hora'),
        })
      }
      if ((data as Row[]).length < 1000) break
    }
    return out
  },

  async queryActivity(query: ActivityQuery): Promise<ActivityPage> {
    const client = requireSupabase()
    let request = client.from('case_audit_log').select('*, cases!inner(request_id, owner_id)', { count: 'exact' }).is('cases.rejected_at', null)
    if (query.scope === 'mine') request = request.eq('cases.owner_id', await currentUserId())
    if (query.from) request = request.gte('created_at', bogotaDayStart(query.from))
    if (query.to) request = request.lt('created_at', bogotaDayStart(query.to, true))
    const group = ACTIVITY_TYPES.find((item) => item.value === query.type)
    if (group) request = request.in('event_type', group.events)
    const from = query.page * query.pageSize
    const { data, count, error } = await request.order('created_at', { ascending: false }).order('id', { ascending: false }).range(from, from + query.pageSize - 1)
    if (error) fail('No se pudo cargar la trazabilidad', error)
    return { rows: (data as Row[]).map(toActivityItem), total: count ?? 0 }
  },

  async getCatalogs(): Promise<CaseCatalogs> {
    const client = requireSupabase()
    const [statuses, types, caseStatuses] = await Promise.all([
      client.from('management_statuses').select('name, category, is_closing').eq('is_active', true).order('sort_order'),
      client.from('error_types').select('name').eq('is_active', true).order('name'),
      client.from('helpeople_statuses').select('name').eq('is_active', true).order('sort_order'),
    ])
    if (statuses.error) fail('No se pudieron cargar los estados de gestión', statuses.error)
    if (types.error) fail('No se pudieron cargar los tipos de error', types.error)
    if (caseStatuses.error) fail('No se pudieron cargar los estados del caso', caseStatuses.error)
    return {
      managementStatuses: (statuses.data as Row[]).map((r) => ({ name: r.name, category: r.category, isClosing: r.is_closing }) as StatusOption),
      errorTypes: (types.data as Row[]).map((r) => r.name as string),
      caseStatuses: (caseStatuses.data as Row[]).map((r) => r.name as string),
    }
  },

  async getRootCauses(application): Promise<RootCauseOption[]> {
    // Todas las causas ACTIVAS del catálogo (el analista puede elegir cualquiera); primero las de la aplicación del caso.
    const client = requireSupabase()
    const { data, error } = await client.from('root_cause_catalog').select('id, code, group_name, final_cause, application_id, applications(name)')
      .eq('is_active', true).order('code').range(0, 4999)
    if (error) fail('No se pudieron cargar las causas raíz', error)
    const rows = (data as Row[]).map((r) => ({
      id: r.id, code: r.code, group: r.group_name, label: r.final_cause, application: (r.applications?.name as string | undefined) ?? 'Sin aplicación',
      propia: Boolean(application.id && r.application_id === application.id),
    }))
    rows.sort((a, b) => Number(b.propia) - Number(a.propia) || a.application.localeCompare(b.application, 'es') || a.code.localeCompare(b.code, 'es', { numeric: true }))
    return rows.map(({ propia, ...option }) => ({ ...option, application: propia ? `${option.application} (aplicación del caso)` : option.application }))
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
      case 'provider_escalation': {
        const ticket = await client.from('cases').update({ provider_service_number: action.ticket }).eq('id', caseId).select('id')
        if (ticket.error) fail('No se pudo registrar el ticket del proveedor', ticket.error)
        if (!ticket.data?.length) throw new Error('No tienes permiso para modificar este caso.')
        const { error } = await client.from('case_management').update({ current_management_status: 'Escalado Al Proveedor' }).eq('case_id', caseId)
        if (error) fail('No se pudo escalar al proveedor', error)
        if (action.info) {
          const note = await client.rpc('add_case_note', { p_case_id: caseId, p_text: `Escalamiento al proveedor: ${action.info}` })
          if (note.error) fail('El caso se escaló, pero no se pudo guardar la información de la gestión', note.error)
        }
        break
      }
      case 'provider_response': {
        const { error } = await client.rpc('register_provider_response', { p_case_id: caseId })
        if (error) fail('No se pudo registrar la respuesta del proveedor', error)
        const note = await client.rpc('add_case_note', { p_case_id: caseId, p_text: `Respuesta del proveedor: ${action.text}` })
        if (note.error) fail('La respuesta se registró, pero no se pudo guardar su contenido', note.error)
        break
      }
      case 'n3': {
        const { error } = await client.rpc('escalate_to_n3', { p_case_id: caseId })
        if (error) fail('No se pudo escalar el caso a N3', error)
        break
      }
      case 'reopen': {
        const { error } = await client.rpc('reopen_case', { p_case_id: caseId, p_reason: action.reason })
        if (error) fail('No se pudo reabrir el caso', error)
        break
      }
      case 'reject': {
        const { error } = await client.rpc('reject_case', { p_case_id: caseId, p_reason: action.reason })
        if (error) fail('No se pudo rechazar el caso', error)
        break
      }
      case 'void': {
        const { error } = await client.rpc('void_case', { p_case_id: caseId, p_reason: action.reason })
        if (error) fail('No se pudo anular el caso', error)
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
      .from('case_audit_log').select('*, cases!inner(request_id, owner_id)').is('cases.rejected_at', null).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(limit)
    if (scope === 'mine') {
      const { data } = await client.auth.getUser()
      if (!data.user) throw new Error('Tu sesión expiró. Inicia sesión nuevamente.')
      query = query.eq('cases.owner_id', data.user.id)
    }
    const { data, error } = await query
    if (error) fail('No se pudo cargar la trazabilidad', error)
    return (data as Row[]).map(toActivityItem)
  },
}
