import type { Workbook } from 'exceljs'
import { CASE_COLUMNS, type ColumnDef } from '../leader/columns'

type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

export const DATE_FORMAT = 'dd/mm/yyyy hh:mm'
export const DAY_FORMAT = 'dd/mm/yyyy'
const BOGOTA_MS = 5 * 3_600_000

/** ExcelJS writes a Date as a serial using its UTC parts, so shift it to make those parts the Bogotá wall clock. */
export function toExcelDate(iso: string): Date | undefined {
  const time = Date.parse(iso)
  return Number.isNaN(time) ? undefined : new Date(time - BOGOTA_MS)
}

/** Migrated cases whose dates had no time carry a flag and store 00:00 Bogotá: they are exported as a day, not as a made-up time. */
function isDayOnly(value: string, row: Row): boolean {
  if (!Array.isArray(row.migration_flags) || !row.migration_flags.includes('fechas_sin_hora')) return false
  const at = new Date(value)
  return at.getUTCHours() === 5 && at.getUTCMinutes() === 0 && at.getUTCSeconds() === 0
}

export type Cell = { value: string | number | Date | null; numFmt?: string }

/** Real values, as the Excel had them: dates and numbers are not text; S/N columns keep the "Si"/"No" text used by existing reports. */
export function cellValue(column: ColumnDef, row: Row): Cell {
  const value = row[column.key]
  if (value === null || value === undefined || value === '') return { value: null }
  if (column.type === 'bool') return { value: value ? 'Si' : 'No' }
  if (column.type === 'number') {
    const number = Number(value)
    return Number.isFinite(number) ? { value: number } : { value: String(value) }
  }
  if (column.type === 'date') {
    const date = toExcelDate(String(value))
    if (!date) return { value: String(value) }
    return { value: date, numFmt: isDayOnly(String(value), row) ? DAY_FORMAT : DATE_FORMAT }
  }
  return { value: String(value) }
}

/** Column width that fits the header and the longest value (bounded so a long note does not stretch the sheet). */
export function columnWidth(header: string, values: (string | number | Date | null)[]): number {
  const longest = values.reduce<number>((max, v) => Math.max(max, v instanceof Date ? 16 : String(v ?? '').split('\n')[0].length), 0)
  return Math.min(60, Math.max(10, Math.min(header.length, 28), longest + 2))
}

export type SummaryData = {
  generatedBy: string
  generatedAt: Date
  filters: string[]
  indicators: { label: string; value: string | number | null }[]
  lists: { title: string; rows: { name: string; count: number }[] }[]
}

export type HistoryRow = { request_id: string; created_at: string; event_type: string; field_label: string | null; old_value: string | null; new_value: string | null; description: string; actor_name: string }

const EVENT_LABELS: Record<string, string> = {
  CASE_CREATED: 'Creación', STATUS_CHANGED: 'Cambio de estado', FIELD_CHANGED: 'Cambio de campo', NOVELTY: 'Novedad',
  PROVIDER_ESCALATED: 'Escalado al proveedor', PROVIDER_RESPONSE: 'Respuesta del proveedor', ESCALATED: 'Escalado a N3',
  ASSIGNED: 'Asignación', REASSIGNED: 'Reasignación', CASE_CLOSED: 'Cierre', CASE_REOPENED: 'Reapertura', CASE_VOIDED: 'Anulación', IMPORTED: 'Importación',
}
const yesNo = (value: string | null) => (value === 'true' ? 'Sí' : value === 'false' ? 'No' : value)

export type WorkbookInput = { rows: Row[]; summary?: SummaryData; history?: HistoryRow[] }

/** Builds the workbook: sheet CASOS (identical to the original Excel), Datos adicionales (platform columns), Resumen and Historial. */
export async function buildCasesWorkbook({ rows, summary, history }: WorkbookInput): Promise<Workbook> {
  const { Workbook } = await import('exceljs')
  const workbook = new Workbook()
  workbook.creator = 'Intellibacklog'
  workbook.created = new Date()

  buildCasosSheet(workbook, rows)
  buildExtraSheet(workbook, rows)

  if (summary) {
    const resumen = workbook.addWorksheet('Resumen')
    resumen.columns = [{ width: 46 }, { width: 22 }]
    resumen.addRow(['Resumen de indicadores']).font = { bold: true, size: 14 }
    resumen.addRow(['Generado por', summary.generatedBy])
    const generated = resumen.addRow(['Fecha de generación', toExcelDate(summary.generatedAt.toISOString())])
    generated.getCell(2).numFmt = DATE_FORMAT
    resumen.addRow(['Casos exportados en la hoja CASOS', rows.length])
    resumen.addRow(['Filtros de la hoja CASOS', summary.filters.length ? summary.filters.join(' · ') : 'Ninguno (todos los casos que puede ver)'])
    resumen.addRow([])
    styleHeader(resumen.addRow(['Indicador', 'Valor']))
    summary.indicators.forEach((i) => resumen.addRow([i.label, i.value]))
    for (const list of summary.lists) {
      resumen.addRow([])
      styleHeader(resumen.addRow([list.title, 'Casos']))
      list.rows.forEach((r) => resumen.addRow([r.name, r.count]))
    }
  }

  if (history) {
    const sheetHistory = workbook.addWorksheet('Historial', { views: [{ state: 'frozen', ySplit: 1 }] })
    const headers = ['IDSOLICITUD', 'FECHA', 'EVENTO', 'CAMPO', 'VALOR ANTERIOR', 'VALOR NUEVO', 'DESCRIPCIÓN', 'RESPONSABLE']
    sheetHistory.columns = headers.map((header, i) => ({ header, width: [14, 18, 22, 28, 30, 40, 40, 24][i] }))
    history.forEach((h) => {
      const row = sheetHistory.addRow([h.request_id, toExcelDate(h.created_at) ?? h.created_at, EVENT_LABELS[h.event_type] ?? 'Otro cambio', h.field_label,
        yesNo(h.old_value), yesNo(h.new_value), h.description, h.actor_name])
      row.getCell(2).numFmt = DATE_FORMAT
    })
    styleHeader(sheetHistory.getRow(1))
    sheetHistory.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } }
  }
  return workbook
}

function styleHeader(row: import('exceljs').Row) {
  row.font = { bold: true }
  row.eachCell((cell) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEAF1FF' } }
    cell.border = { bottom: { style: 'thin', color: { argb: 'FF9DB4E8' } } }
    cell.alignment = { vertical: 'middle' }
  })
}

// ---------------------------------------------------------------------------- Hoja CASOS idéntica a la del Excel original
// Valores tomados del libro «Backlog Soporte Aplicaciones» (hoja CASOS, tabla tblCasos): anchos, colores de encabezado y de celda,
// formatos de fecha, estilo de tabla TableStyleLight8, sin cuadrícula y primera fila fija.
const EXCEL_WIDTHS = [18.54, 26.45, 24, 19.45, 95.45, 24.45, 26.54, 24.45, 33.18, 99.82, 27.45, 27.45, 24.45, 19.54, 21.54, 21.54, 35, 30.54, 30.54, 30.54, 23.45, 25.45, 25.45, 25.45, 19.82, 108.54]
const HEADER_BLUE = 'FFB4C6E7'
const HEADER_GREEN = 'FF92D050'
const HEADER_GOLD = 'FFFFE699'
const HEADER_RED = 'FFFF0000'
// A..Z: azul claro (datos que se escriben), verde (fórmulas o catálogo), dorado (fechas de gestión), rojo (Fecha en que se escalo a SN3).
const HEADER_FILLS = [HEADER_BLUE, HEADER_BLUE, HEADER_GREEN, HEADER_GREEN, HEADER_BLUE, HEADER_GOLD, HEADER_GOLD, HEADER_GREEN, HEADER_GREEN, HEADER_BLUE,
  HEADER_GREEN, HEADER_GREEN, HEADER_GREEN, HEADER_GREEN, HEADER_GREEN, HEADER_RED, HEADER_BLUE, HEADER_GREEN, HEADER_BLUE, HEADER_GREEN,
  HEADER_GREEN, HEADER_GREEN, HEADER_BLUE, HEADER_GREEN, HEADER_GREEN, HEADER_GREEN]
const CELL_BLUE = 'FF8FAADC'   // columnas que en el Excel vienen de Base SN1 (APLICACIÓN, DUEÑO, NOMBRE PROVEEDOR, ESTADO, FECHA RECEPCION, FECHA CIERRE)
const CELL_GOLD = 'FFFFD966'   // columnas de gestión con lista desplegable en el Excel
const CELL_FILLS: (string | null)[] = [null, null, CELL_BLUE, CELL_BLUE, null, null, null, CELL_BLUE, CELL_GOLD, null,
  CELL_GOLD, CELL_GOLD, CELL_BLUE, CELL_GOLD, CELL_GOLD, CELL_GOLD, null, CELL_BLUE, null, CELL_BLUE,
  CELL_GOLD, CELL_GOLD, null, CELL_GOLD, CELL_GOLD, CELL_GOLD]
/** In the Excel, F, G and P show only the day; R, S and T show day and time. */
const DAY_ONLY_COLUMNS = new Set(['last_managed_at', 'last_provider_response_at', 'escalated_to_n3_at'])
const thin = { style: 'thin' as const, color: { argb: 'FF000000' } }

/** IDSOLICITUD is a number in the Excel (format 0); anything that is not only digits stays as text. */
function excelCell(column: ColumnDef, row: Row): Cell {
  if (column.key === 'request_id') {
    const raw = String(row.request_id ?? '').trim()
    return /^\d{1,15}$/.test(raw) ? { value: Number(raw), numFmt: '0' } : { value: raw || null }
  }
  // ¿Se escalo a N3?: «Si» solo cuando se escaló (y entonces lleva su fecha); en cualquier otro caso «No», nunca vacío.
  if (column.key === 'escalated_to_n3') return { value: row.escalated_to_n3 === true ? 'Si' : 'No' }
  const cell = cellValue(column, row)
  if (cell.value instanceof Date && DAY_ONLY_COLUMNS.has(column.key)) return { ...cell, numFmt: DAY_FORMAT }
  return cell
}

function buildCasosSheet(workbook: Workbook, rows: Row[]) {
  const columns = CASE_COLUMNS.filter((column) => column.excel)
  const sheet = workbook.addWorksheet('CASOS', { views: [{ state: 'frozen', ySplit: 1, showGridLines: false }] })
  sheet.properties.defaultRowHeight = 15
  columns.forEach((_, i) => { sheet.getColumn(i + 1).width = EXCEL_WIDTHS[i] ?? 20 })
  const cells = rows.map((row) => columns.map((column) => excelCell(column, row)))

  if (cells.length > 0) {
    sheet.addTable({
      name: 'tblCasos', ref: 'A1', headerRow: true,
      style: { theme: 'TableStyleLight8', showRowStripes: true },
      columns: columns.map((column) => ({ name: column.label, filterButton: true })),
      rows: cells.map((rowCells) => rowCells.map((c) => c.value)),
    })
  } else {
    sheet.addRow(columns.map((column) => column.label))
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } }
  }

  const header = sheet.getRow(1)
  header.height = 35.15
  columns.forEach((_, i) => {
    const cell = header.getCell(i + 1)
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF000000' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILLS[i] ?? HEADER_BLUE } }
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }
    cell.border = { left: thin, right: thin, bottom: thin }
  })
  cells.forEach((rowCells, r) => {
    const row = sheet.getRow(r + 2)
    row.height = 15
    rowCells.forEach((c, i) => {
      const cell = row.getCell(i + 1)
      cell.font = { name: 'Calibri', size: 11, color: { argb: 'FF000000' } }
      if (c.numFmt) cell.numFmt = c.numFmt
      const fill = CELL_FILLS[i]
      if (fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } }
      const key = columns[i].key
      cell.alignment = key === 'subject' || key === 'observations' || key === 'root_cause'
        ? { horizontal: 'left', vertical: 'middle' }
        : { horizontal: 'center', vertical: 'middle' }
      cell.border = { left: thin, right: thin, bottom: thin }
    })
  })
}

/** Columns that the platform adds and the Excel did not have: kept in their own sheet so CASOS stays identical to the Excel. */
function buildExtraSheet(workbook: Workbook, rows: Row[]) {
  const extra = CASE_COLUMNS.filter((column) => !column.excel)
  if (extra.length === 0) return
  const columns = [CASE_COLUMNS.find((column) => column.key === 'request_id')!, ...extra]
  const sheet = workbook.addWorksheet('Datos adicionales', { views: [{ state: 'frozen', ySplit: 1 }] })
  const cells = rows.map((row) => columns.map((column) => cellValue(column, row)))
  sheet.columns = columns.map((column, index) => ({ header: column.label, key: column.key, width: columnWidth(column.label, cells.map((r) => r[index].value)) }))
  cells.forEach((rowCells) => {
    const added = sheet.addRow(rowCells.map((c) => c.value))
    rowCells.forEach((c, index) => { if (c.numFmt) added.getCell(index + 1).numFmt = c.numFmt })
  })
  styleHeader(sheet.getRow(1))
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } }
}

/** Browser download of the workbook (the file never goes through a server). */
export async function downloadWorkbook(workbook: Workbook, fileName: string): Promise<void> {
  const buffer = await workbook.xlsx.writeBuffer()
  const url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export const exportFileName = (prefix: string, date = new Date()) =>
  `${prefix}_${new Date(date.getTime() - BOGOTA_MS).toISOString().slice(0, 16).replace(/[-:]/g, '').replace('T', '_')}.xlsx`
