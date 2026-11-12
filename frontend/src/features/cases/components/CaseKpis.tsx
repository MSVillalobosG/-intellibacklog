import type { ReactNode } from 'react'
import { Paper, Typography } from '@mui/material'
import type { CaseSummary } from '../data/repositoryTypes'

/** Indicator card shared by the inbox and the analyst indicators page. */
export function KpiCard({ label, value, help }: { label: string; value: ReactNode; help: string }) {
  return (
    <Paper variant="outlined" className="rounded-lg p-4">
      <Typography variant="caption" className="font-medium uppercase tracking-wide text-slate-500">{label}</Typography>
      <Typography component="p" variant="h4" className="font-semibold text-slate-900">{value}</Typography>
      <Typography component="p" variant="caption" className="text-slate-500">{help}</Typography>
    </Paper>
  )
}

/** Indicators computed by the server with the same filters as the inbox views. */
function CaseKpis({ summary }: { summary: CaseSummary }) {
  const { views } = summary
  // Without any open case that carries a due date, "0" would be a made-up figure: it cannot be calculated.
  const hasDeadlines = summary.withDueDate > 0
  const noDeadlineHelp = 'No disponible: ningún caso abierto tiene fecha de vencimiento (se importa de Helpeople).'
  const kpis = [
    { label: 'Mis casos activos', value: views.todos + views.pendientes + views.escalados, help: 'Asignados a ti, sin cierre ni anulación.' },
    { label: 'Pendientes de respuesta', value: views.pendientes, help: 'A la espera de un usuario, infraestructura u operadores.' },
    { label: 'Próximos a vencer', value: hasDeadlines ? summary.dueSoon : '—', help: hasDeadlines ? 'Vencen hoy o en los próximos 2 días.' : noDeadlineHelp },
    { label: 'Vencidos', value: hasDeadlines ? summary.overdue : '—', help: hasDeadlines ? 'Pasó la fecha de vencimiento de Helpeople y siguen abiertos.' : noDeadlineHelp },
  ]

  return (
    <section aria-label="Indicadores" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {kpis.map((kpi) => <KpiCard key={kpi.label} {...kpi} />)}
    </section>
  )
}

export default CaseKpis
