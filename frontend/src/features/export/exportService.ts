import { requireSupabase } from '../../lib/supabase'
import { casesRepository } from '../cases/data/casesRepository'
import { getView } from '../cases/data/caseViews'
import { SLA_LABELS } from '../cases/data/caseRules'
import type { CaseQuery } from '../cases/data/repositoryTypes'
import { CASE_COLUMNS } from '../leader/columns'
import { getDashboard, queryFull, type FullQuery } from '../leader/leaderService'
import { buildCasesWorkbook, downloadWorkbook, exportFileName, type HistoryRow, type SummaryData } from './excelExport'

type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

/** What to export: the Excel-like full view (leader) or the user's current inbox, with the filters on screen. */
export type ExportSource = { kind: 'full'; query: FullQuery } | { kind: 'inbox'; query: CaseQuery }
export type ExportOptions = { summary: boolean; history: boolean }
export type ExportProgress = (message: string, done: number, total: number) => void

const PAGE = 1000
const CHUNK = 50
export const MAX_ROWS = 50_000

/** Human description of the active filters, written in the Resumen sheet. */
export function describeFilters(source: ExportSource): string[] {
  if (source.kind === 'inbox') {
    const q = source.query
    return [`Vista: ${getView(q.view).title}`, q.search && `Búsqueda: "${q.search}"`, q.status && `Estado de gestión: ${q.status}`, q.priority && `Prioridad: ${q.priority}`,
      q.application && `Aplicación: ${q.application}`, q.due && `Cumplimiento SLA: ${SLA_LABELS[q.due]}`,
      q.provider && `Proveedor: ${q.provider}`, q.follow === 'stale' && 'Seguimiento: sin gestión reciente', q.follow === 'n3' && 'Seguimiento: escalados a N3'].filter((x): x is string => Boolean(x))
  }
  const out: string[] = []
  if (source.query.search) out.push(`Búsqueda global: "${source.query.search}"`)
  for (const [key, f] of Object.entries(source.query.filters)) {
    const label = CASE_COLUMNS.find((c) => c.key === key)?.label.slice(0, 40) ?? key
    if (f.text) out.push(`${label} contiene "${f.text}"`)
    if (f.bool) out.push(`${label}: ${f.bool === 'true' ? 'Sí' : 'No'}`)
    if (f.from || f.to) out.push(`${label}: ${f.from ?? '…'} a ${f.to ?? '…'}`)
  }
  return out
}

async function fetchChunks<T>(ids: string[], load: (chunk: string[]) => Promise<T[]>, onProgress: (done: number) => void): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; from < ids.length; from += CHUNK) {
    out.push(...(await load(ids.slice(from, from + CHUNK))))
    onProgress(Math.min(from + CHUNK, ids.length))
  }
  return out
}

async function fetchRows(source: ExportSource, progress: ExportProgress): Promise<Row[]> {
  if (source.kind === 'full') {
    const rows: Row[] = []
    for (let page = 0; ; page++) {
      const result = await queryFull({ ...source.query, page, pageSize: PAGE })
      if (result.total > MAX_ROWS) throw new Error(`Hay ${result.total} casos con estos filtros. Acota los filtros (máximo ${MAX_ROWS}).`)
      rows.push(...result.rows)
      progress('Leyendo casos', rows.length, result.total)
      if (rows.length >= result.total || result.rows.length === 0) return rows
    }
  }
  // Inbox: the ids come from the same filtered, sorted query the user sees; the full rows are read by id.
  const ids: string[] = []
  for (let page = 0; ; page++) {
    const result = await casesRepository.queryCases({ ...source.query, page, pageSize: 500 })
    if (result.total > MAX_ROWS) throw new Error(`Hay ${result.total} casos con estos filtros. Acota los filtros (máximo ${MAX_ROWS}).`)
    ids.push(...result.rows.map((c) => c.id))
    progress('Leyendo casos', ids.length, result.total)
    if (ids.length >= result.total || result.rows.length === 0) break
  }
  const client = requireSupabase()
  const rows = await fetchChunks(ids, async (chunk) => {
    const { data, error } = await client.from('case_full').select('*').in('id', chunk)
    if (error) throw new Error('No se pudieron leer los datos de los casos. Inténtalo de nuevo.')
    return data as Row[]
  }, (done) => progress('Leyendo datos completos', done, ids.length))
  const order = new Map(ids.map((id, index) => [id, index]))
  return rows.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))
}

async function fetchHistory(caseIds: string[], progress: ExportProgress): Promise<HistoryRow[]> {
  const client = requireSupabase()
  const out: HistoryRow[] = []
  await fetchChunks(caseIds, async (chunk) => {
    const part: HistoryRow[] = []
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await client.from('case_audit_log')
        .select('created_at, event_type, field_label, old_value, new_value, description, actor_name, cases!inner(request_id)')
        .in('case_id', chunk).order('case_id').order('created_at').order('id').range(from, from + PAGE - 1)
      if (error) throw new Error('No se pudo leer el historial. Inténtalo de nuevo.')
      part.push(...(data as Row[]).map((r) => ({ ...r, request_id: r.cases.request_id }) as HistoryRow))
      if ((data?.length ?? 0) < PAGE) return part
    }
  }, (done) => progress('Leyendo historial', done, caseIds.length)).then((chunks) => out.push(...chunks))
  return out
}

async function buildSummary(source: ExportSource, generatedBy: string): Promise<SummaryData> {
  const m = await getDashboard({ from: '', to: '', application: '', owner: '' })
  const pct = (v: number | null) => (v === null ? null : `${v} %`)
  return {
    generatedBy, generatedAt: new Date(), filters: describeFilters(source),
    indicators: [
      { label: 'Casos abiertos', value: m.open }, { label: 'Abiertos que cumplen SLA', value: m.sla_cumple_open }, { label: 'Abiertos que no cumplen SLA', value: m.sla_no_cumple_open },
      { label: 'Cerrados en el mes', value: m.closed_this_month }, { label: 'Cerrados (total)', value: m.closed }, { label: 'Cumplimiento SLA', value: pct(m.sla_pct) },
      { label: 'Resueltos en primera entrega', value: pct(m.first_delivery_pct) }, { label: 'Cerrados tecnológicos', value: pct(m.technological_pct) },
      { label: 'Cerrados no tecnológicos', value: pct(m.non_technological_pct) }, { label: 'Cerrados sin causa raíz', value: pct(m.without_root_cause_pct) },
      { label: 'Casos que afectaron al cliente', value: m.customer_affected }, { label: 'Minutos de indisponibilidad', value: Number(m.outage_minutes) },
    ],
    lists: [
      { title: 'Carga por analista (casos abiertos)', rows: m.load_by_analyst }, { title: 'Casos por aplicación', rows: m.by_application },
      { title: 'Top 10 causas raíz (cerrados)', rows: m.top_root_causes },
    ],
  }
}

/** Reads everything with the filters in force, builds the workbook and downloads it. Returns the number of cases exported. */
export async function runExport(source: ExportSource, options: ExportOptions, generatedBy: string, progress: ExportProgress): Promise<number> {
  const rows = await fetchRows(source, progress)
  if (rows.length === 0) throw new Error('No hay casos para exportar con los filtros actuales.')
  const history = options.history ? await fetchHistory(rows.map((r) => r.id as string), progress) : undefined
  progress('Armando el archivo', 1, 1)
  const summary = options.summary ? await buildSummary(source, generatedBy) : undefined
  await downloadWorkbook(await buildCasesWorkbook({ rows, summary, history }), exportFileName(source.kind === 'full' ? 'Casos_completo' : 'Mis_casos'))
  return rows.length
}
