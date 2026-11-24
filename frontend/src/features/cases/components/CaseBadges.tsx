import type { SupportCase } from '../types/SupportCase'
import { DUE_LABELS, SLA_LABELS } from '../data/caseRules'
import FlagIcon from '@mui/icons-material/Flag'
import type { CasePriority } from '../types/SupportCase'

const priorityStyle: Record<CasePriority, string> = {
  Alta: 'bg-red-50 text-red-700 ring-red-200',
  Media: 'bg-amber-50 text-amber-700 ring-amber-200',
  Baja: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
}

/** Priority is shown with flag + text, never by color alone. */
export function PriorityBadge({ priority }: { priority?: string }) {
  if (!priority) return <span className="text-muted">—</span>
  const style = priorityStyle[priority as CasePriority] ?? 'bg-slate-50 text-slate-700 ring-slate-200'
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${style}`}>
      <FlagIcon sx={{ fontSize: 13 }} />{priority}
    </span>
  )
}

function toneFor(text: string): string {
  const value = text.toLocaleLowerCase()
  if (value.includes('cerrad') || value.includes('resuelt')) return 'bg-emerald-50 text-emerald-700 ring-emerald-200'
  if (value.includes('anulad')) return 'bg-slate-100 text-slate-600 ring-slate-200'
  if (value.includes('tercero') || value.includes('pendiente') || value.includes('suspendid')) return 'bg-amber-50 text-amber-700 ring-amber-200'
  if (value.includes('escalad')) return 'bg-red-50 text-red-700 ring-red-200'
  return 'bg-blue-50 text-blue-700 ring-blue-200'
}

export function StatusBadge({ label }: { label?: string }) {
  if (!label) return <span className="text-muted">—</span>
  return <span className={`inline-flex max-w-full items-center truncate rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${toneFor(label)}`}>{label}</span>
}

const dueTone: Record<NonNullable<SupportCase['dueStatus']>, string> = {
  vencido: 'border-red-300 bg-red-50 text-red-700', hoy: 'border-amber-300 bg-amber-50 text-amber-800',
  dos_dias: 'border-yellow-300 bg-yellow-50 text-yellow-800', al_dia: 'border-green-300 bg-green-50 text-green-700',
  sin_fecha: 'border-slate-200 bg-slate-50 text-slate-500',
}

/** Deadline semaphore (rule 10). */
export function DueBadge({ status }: { status?: SupportCase['dueStatus'] }) {
  const value = status ?? 'sin_fecha'
  return <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${dueTone[value]}`}>{value === 'sin_fecha' ? '—' : DUE_LABELS[value]}</span>
}

const APP_TONES = [
  'bg-blue-50 text-blue-700 ring-blue-200', 'bg-emerald-50 text-emerald-700 ring-emerald-200', 'bg-violet-50 text-violet-700 ring-violet-200',
  'bg-amber-50 text-amber-800 ring-amber-200', 'bg-cyan-50 text-cyan-700 ring-cyan-200', 'bg-rose-50 text-rose-700 ring-rose-200',
  'bg-indigo-50 text-indigo-700 ring-indigo-200', 'bg-teal-50 text-teal-700 ring-teal-200', 'bg-orange-50 text-orange-700 ring-orange-200',
]

/** Application as a coloured badge; the colour is derived from the name, so the same application always has the same colour. */
export function AppBadge({ name }: { name?: string }) {
  if (!name) return <span className="text-muted">—</span>
  let hash = 0
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return <span className={`inline-flex max-w-full items-center truncate rounded-md px-2 py-0.5 text-xs font-bold tracking-wide ring-1 ${APP_TONES[hash % APP_TONES.length]}`}>{name}</span>
}

const slaTone = { cumple: 'border-green-300 bg-green-50 text-green-700', no_cumple: 'border-red-300 bg-red-50 text-red-700' } as const

/** Cumplimiento SLA de Helpeople (Base SN1): «Cumple» en verde, «No cumple» en rojo; sin dato, «—». */
export function SlaBadge({ status }: { status?: SupportCase['slaStatus'] }) {
  if (!status || status === 'sin_dato') return <span className="text-muted" title="La solicitud aún no trae Cumplimiento SLA en la Base SN1">—</span>
  return <span className={`inline-block whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${slaTone[status]}`}>{SLA_LABELS[status]}</span>
}
