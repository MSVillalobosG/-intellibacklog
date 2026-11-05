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
