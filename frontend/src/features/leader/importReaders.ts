/** Reading and mapping of the files the leader uploads (Helpeople report and root-cause catalog). Pure functions, tested. */

export type RawRow = Record<string, unknown>

/** Header without accents, case, spaces or punctuation: "Causa Final (usar para el backlog)" -> "causafinalusarparaelbacklog". */
export function normalizeHeader(value: unknown): string {
  return String(value ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '')
}

const text = (value: unknown): string | undefined => {
  if (value === null || value === undefined) return undefined
  const out = (value instanceof Date ? toBogotaIso(value) : String(value)).replace(/\u00a0/g, ' ').trim()
  return out === '' ? undefined : out
}

/** Excel stores local wall-clock time; ExcelJS exposes it as a Date whose UTC parts are that wall clock. */
export function toBogotaIso(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}T${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}-05:00`
}

const DATE_TEXT = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/

/** Date cell (Date object, Excel serial or dd/mm/aaaa [hh:mm]) -> ISO with the Bogotá offset; anything else -> undefined. */
export function toIso(value: unknown, hour?: unknown): string | undefined {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? undefined : toBogotaIso(value)
  const raw = text(value)
  if (!raw) return undefined
  const match = DATE_TEXT.exec(raw)
  let date: Date | undefined
  if (match) {
    const [, d, m, y, h, min, s] = match
    const candidate = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d), Number(h ?? 0), Number(min ?? 0), Number(s ?? 0)))
    if (candidate.getUTCMonth() === Number(m) - 1 && candidate.getUTCDate() === Number(d)) date = candidate
  } else if (/^\d+(\.\d+)?$/.test(raw) && Number(raw) > 20000 && Number(raw) < 80000) {
    date = new Date(Date.UTC(1899, 11, 30) + Math.round(Number(raw) * 86_400_000))
  }
  if (!date) return undefined
  const extra = text(hour)?.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/)
  if (extra && date.getUTCHours() === 0 && date.getUTCMinutes() === 0) date.setUTCHours(Number(extra[1]), Number(extra[2]), Number(extra[3] ?? 0))
  return toBogotaIso(date)
}

/** CSV with quoted fields; the delimiter (comma or semicolon) is detected from the header line. */
export function parseCsv(content: string): string[][] {
  const clean = content.replace(/^\uFEFF/, '')
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? ''
  const delimiter = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ','
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i]
    if (quoted) {
      if (c === '"' && clean[i + 1] === '"') { field += '"'; i++ }
      else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === delimiter) { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && clean[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.some((cell) => cell !== '')) rows.push(row)
      row = []
    } else field += c
  }
  row.push(field)
  if (row.some((cell) => cell !== '')) rows.push(row)
  return rows
}

/** Rows as objects keyed by the normalized header. */
export function tableFromMatrix(matrix: unknown[][]): RawRow[] {
  const [header, ...body] = matrix
  if (!header) return []
  const keys = header.map(normalizeHeader)
  return body.map((cells) => Object.fromEntries(keys.map((key, i) => [key, cells[i]]).filter(([key]) => key !== '')))
}

export type HelpeopleRow = {
  request_id?: string; helpeople_status?: string; order_number?: string; order_status?: string; started_at?: string; due_at?: string
  nature?: string; service?: string; activity?: string; application?: string; filed_by?: string; received_by?: string
  responsible_user?: string; responsible_name?: string; description?: string; sla_compliance?: string; closed_at?: string
  requester_user?: string; requester_name?: string
}

/** Base SN1 columns -> fields of helpeople_requests. ESTADO ORDEN is the status shown in the platform. */
export function mapHelpeopleRow(raw: RawRow): HelpeopleRow {
  return {
    request_id: text(raw.idsolicitud), helpeople_status: text(raw.estadoors), order_number: text(raw.ordenservicio), order_status: text(raw.estadoorden),
    started_at: toIso(raw.fechainicioors, raw.horainicioors), due_at: toIso(raw.fechavencimientosolicitud, raw.horavencimientosolicitud),
    nature: text(raw.naturaleza), service: text(raw.serviciocas), activity: text(raw.actividad), application: text(raw.aplicacion),
    filed_by: text(raw.usuarioradica), received_by: text(raw.recibidapor), responsible_user: text(raw.usuarioresponsableot),
    responsible_name: text(raw.nombreusuarioresponsableot), description: text(raw.descripcionsolicitud),
    // El SLA sale solo de «Cumplimiento SLA» (decisión del líder, 24/11/2026).
    sla_compliance: text(raw.cumplimientosla), closed_at: toIso(raw.fechacierreordenservicio),
    requester_user: text(raw.usuario), requester_name: text(raw.nombreusuario),
  }
}

/** A request can appear once per service order; like the Excel lookup, the first row wins. */
export function dedupeFirst(rows: HelpeopleRow[]): { rows: HelpeopleRow[]; duplicates: number } {
  const seen = new Set<string>()
  const kept: HelpeopleRow[] = []
  let duplicates = 0
  for (const row of rows) {
    const key = row.request_id
    if (key) {
      if (seen.has(key)) { duplicates++; continue }
      seen.add(key)
    }
    kept.push(row)
  }
  return { rows: kept, duplicates }
}

export type RootCauseRow = {
  application?: string; code?: string; group_name?: string; detail?: string; origin?: string; origin_detail?: string; detail2?: string; final_cause?: string
}

/** Sheet "Causa Raíz Nueva": the value used for the backlog is "Causa Final (usar para el backlog)". */
export function mapRootCauseRow(raw: RawRow): RootCauseRow {
  return {
    application: text(raw.aplicacion), code: text(raw.codigo), group_name: text(raw.causaraizgrupo), detail: text(raw.causaraizdetalle),
    origin: text(raw.origen), origin_detail: text(raw.origendetalle), detail2: text(raw.causaraizdetalle2), final_cause: text(raw.causafinalusarparaelbacklog),
  }
}

export const isEmptyRow = (row: object) => Object.values(row).every((value) => value === undefined)

/** Cell value from ExcelJS (formula results, rich text, hyperlinks) as a plain value. */
function plainCell(value: unknown): unknown {
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const v = value as { result?: unknown; richText?: { text: string }[]; text?: unknown }
    if ('result' in v) return plainCell(v.result)
    if (v.richText) return v.richText.map((part) => part.text).join('')
    if ('text' in v) return v.text
    return undefined
  }
  return value
}

/** Reads the first sheet whose name matches (or the first sheet) of an .xlsx, or a .csv, as rows keyed by normalized header. */
export async function readTable(file: File, preferredSheet: string): Promise<RawRow[]> {
  if (/\.csv$/i.test(file.name)) return tableFromMatrix(parseCsv(await file.text()))
  if (!/\.xlsx$/i.test(file.name)) throw new Error('Usa un archivo .xlsx o .csv.')
  const { Workbook } = await import('exceljs')
  const workbook = new Workbook()
  await workbook.xlsx.load(await file.arrayBuffer())
  const wanted = normalizeHeader(preferredSheet)
  const sheet = workbook.worksheets.find((s) => normalizeHeader(s.name) === wanted) ?? workbook.worksheets.find((s) => s.state === 'visible') ?? workbook.worksheets[0]
  if (!sheet) throw new Error('El archivo no tiene hojas.')
  const matrix: unknown[][] = []
  sheet.eachRow({ includeEmpty: false }, (row) => { matrix.push((row.values as unknown[]).slice(1).map(plainCell)) })
  return tableFromMatrix(matrix)
}
