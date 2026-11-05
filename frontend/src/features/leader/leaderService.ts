import { requireSupabase } from '../../lib/supabase'
import { CASE_COLUMNS, COLUMN_KEYS } from './columns'

type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

/** Errors raised by the database rules (P0001) carry a clear Spanish message; anything else gets a generic one. */
function fail(action: string, error: { message: string; code?: string }): never {
  console.error(action, error)
  if (error.code === 'P0001') throw new Error(error.message)
  throw new Error(`${action}. Inténtalo de nuevo.`)
}

/** Start of a Bogotá calendar day (or of the next one) as a timestamp with offset. */
function bogotaDay(day: string, next = false): string {
  const date = new Date(`${day}T00:00:00Z`)
  if (next) date.setUTCDate(date.getUTCDate() + 1)
  return `${date.toISOString().slice(0, 10)}T00:00:00-05:00`
}

const safeTerm = (value: string) => value.replace(/[,()*%\\:]/g, ' ').replace(/\s+/g, ' ').trim()

// ---------------------------------------------------------------------------- Vista completa
export type ColumnFilter = { text?: string; bool?: 'true' | 'false'; from?: string; to?: string }
export type FullQuery = {
  search: string
  filters: Record<string, ColumnFilter>
  sort: { key: string; direction: 'asc' | 'desc' }
  page: number
  pageSize: number
}
export type Page<T> = { rows: T[]; total: number }

/** Applies the filters of the full view. Only known columns are accepted (the key never comes from free text). */
export function applyFullFilters<T extends { or: (f: string) => T; ilike: (c: string, p: string) => T; eq: (c: string, v: unknown) => T; gte: (c: string, v: string) => T; lt: (c: string, v: string) => T }>(
  request: T, query: Pick<FullQuery, 'search' | 'filters'>,
): T {
  let next = request
  const term = safeTerm(query.search)
  if (term) next = next.or(['request_id', 'subject', 'application', 'owner_name', 'observations', 'affected_user'].map((c) => `${c}.ilike.*${term}*`).join(','))
  for (const [key, filter] of Object.entries(query.filters)) {
    if (!COLUMN_KEYS.has(key)) continue
    const text = filter.text ? safeTerm(filter.text) : ''
    if (text) next = next.ilike(key, `*${text}*`)
    if (filter.bool) next = next.eq(key, filter.bool === 'true')
    if (filter.from) next = next.gte(key, bogotaDay(filter.from))
    if (filter.to) next = next.lt(key, bogotaDay(filter.to, true))
  }
  return next
}

export async function queryFull(query: FullQuery): Promise<Page<Row>> {
  if (!COLUMN_KEYS.has(query.sort.key)) throw new Error('Columna de orden no válida.')
  let request = requireSupabase().from('case_full').select('*', { count: 'exact' }).is('voided_at', null)
  request = applyFullFilters(request, query)
  request = request.order(query.sort.key, { ascending: query.sort.direction === 'asc', nullsFirst: false }).order('request_id')
  const from = query.page * query.pageSize
  const { data, count, error } = await request.range(from, from + query.pageSize - 1)
  if (error) fail('No se pudo cargar la vista completa', error)
  return { rows: data as Row[], total: count ?? 0 }
}

// ---------------------------------------------------------------------------- Inconsistencias
export const INCONSISTENCY_REASONS: { code: string; label: string }[] = [
  { code: 'cerrado_helpeople_abierto', label: 'Cerrado aquí, abierto en Helpeople' },
  { code: 'abierto_helpeople_cerrado', label: 'Abierto aquí, cerrado en Helpeople' },
  { code: 'cerrado_sin_causa_raiz', label: 'Cerrado sin causa raíz' },
  { code: 'cierre_incompleto', label: 'Cierre con datos incompletos' },
  { code: 'causa_sin_mapear', label: 'Causa raíz sin mapear' },
  { code: 'estado_inferido_migracion', label: 'Estado inferido en la migración' },
  { code: 'sin_gestion', label: 'Abierto sin gestión' },
  { code: 'proveedor_sin_respuesta', label: 'Proveedor sin respuesta' },
  { code: 'vencido_abierto', label: 'Vencido y abierto' },
  { code: 'sin_dueno', label: 'Sin responsable' },
]

export type InconsistencyQuery = { reason: string; search: string; page: number; pageSize: number }

export async function queryInconsistencies(query: InconsistencyQuery): Promise<Page<Row>> {
  let request = requireSupabase().from('case_inconsistencies').select('*', { count: 'exact' })
  if (query.reason) request = request.eq('reason_code', query.reason)
  const term = safeTerm(query.search)
  if (term) request = request.or(['request_id', 'subject', 'application', 'owner_name'].map((c) => `${c}.ilike.*${term}*`).join(','))
  const from = query.page * query.pageSize
  const { data, count, error } = await request.order('due_eff', { ascending: true, nullsFirst: false }).order('request_id').order('reason_code').range(from, from + query.pageSize - 1)
  if (error) fail('No se pudieron cargar las inconsistencias', error)
  return { rows: data as Row[], total: count ?? 0 }
}

// ---------------------------------------------------------------------------- Reasignación
export type Analyst = { id: string; name: string }

export async function listAnalysts(): Promise<Analyst[]> {
  const { data, error } = await requireSupabase().rpc('list_assignable_analysts')
  if (error) fail('No se pudo cargar la lista de analistas', error)
  return (data as Row[]).map((row) => ({ id: row.id as string, name: row.full_name as string }))
}

/** Reassigns the cases in one request; the database records one REASSIGNED event per case. Returns how many changed. */
export async function reassignCases(caseIds: string[], ownerId: string): Promise<number> {
  const { data, error } = await requireSupabase().from('cases').update({ owner_id: ownerId }).in('id', caseIds).select('id')
  if (error) fail('No se pudieron reasignar los casos', error)
  return data?.length ?? 0
}

// ---------------------------------------------------------------------------- Tablero
export type NamedCount = { name: string; count: number }
export type DashboardMetrics = {
  open: number; due_soon: number; overdue: number; closed: number; closed_this_month: number
  sla_pct: number | null; first_delivery_pct: number | null; technological_pct: number | null; non_technological_pct: number | null
  without_root_cause_pct: number | null; customer_affected: number; outage_minutes: number
  load_by_analyst: NamedCount[]; by_application: NamedCount[]; top_root_causes: NamedCount[]
  monthly_trend: { month: string; received: number; closed: number }[]
}
export type DashboardFilters = { from: string; to: string; application: string; owner: string }

export async function getDashboard(filters: DashboardFilters): Promise<DashboardMetrics> {
  const { data, error } = await requireSupabase().rpc('dashboard_metrics', {
    p_from: filters.from || null, p_to: filters.to || null, p_application: filters.application || null, p_owner: filters.owner || null,
  })
  if (error) fail('No se pudo cargar el tablero', error)
  return data as DashboardMetrics
}

export const EXCEL_COLUMNS = CASE_COLUMNS.filter((column) => column.excel)

// ---------------------------------------------------------------------------- Importaciones
export type ImportKind = 'helpeople' | 'catalogo_causa_raiz'
export type BatchResult = {
  read: number; created: number; updated?: number; rejected: number
  skipped_not_n2?: number; unregistered?: number; skipped_existing?: number
  errors: { row: number; request_id?: string; code?: string; reason: string }[]
}
export type ImportRecord = {
  id: string; type: ImportKind | 'historico'; file_name: string | null; status: 'en_proceso' | 'terminada' | 'fallida'
  rows_read: number; rows_created: number; rows_updated: number; rows_rejected: number; rows_skipped: number
  details: { row: number; request_id?: string; code?: string; reason: string }[]; created_at: string; finished_at: string | null
}

export async function startImport(kind: ImportKind, fileName: string): Promise<string> {
  const { data, error } = await requireSupabase().rpc('start_import', { p_type: kind, p_file: fileName })
  if (error) fail('No se pudo iniciar la importación', error)
  return data as string
}

export async function sendImportBatch(kind: ImportKind, importId: string, rows: object[]): Promise<BatchResult> {
  const fn = kind === 'helpeople' ? 'import_helpeople_batch' : 'import_root_causes_batch'
  const { data, error } = await requireSupabase().rpc(fn, { p_import_id: importId, p_rows: rows })
  if (error) fail('No se pudo importar un lote del archivo', error)
  return data as BatchResult
}

export async function finishImport(importId: string, status: 'terminada' | 'fallida'): Promise<void> {
  const { error } = await requireSupabase().rpc('finish_import', { p_import_id: importId, p_status: status })
  if (error) fail('No se pudo cerrar la importación', error)
}

export async function listImports(limit = 20): Promise<ImportRecord[]> {
  const { data, error } = await requireSupabase().from('imports').select('*').order('created_at', { ascending: false }).limit(limit)
  if (error) fail('No se pudo cargar el historial de importaciones', error)
  return data as ImportRecord[]
}
