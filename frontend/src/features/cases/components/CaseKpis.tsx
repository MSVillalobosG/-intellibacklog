import { Paper, Typography } from '@mui/material'
import type { CaseSummary } from '../data/repositoryTypes'

/** Indicators computed by the server with the same filters as the inbox views. */
function CaseKpis({ summary }: { summary: CaseSummary }) {
  const { views } = summary
  const kpis = [
    { label: 'Mis casos activos', value: views.todos + views.pendientes + views.escalados, help: 'Asignados a ti, sin cierre ni anulación.' },
    { label: 'Pendientes de respuesta', value: views.pendientes, help: 'A la espera de un usuario, infraestructura u operadores.' },
    { label: 'Próximos a vencer', value: summary.dueSoon, help: 'Vencen hoy o en los próximos 2 días.' },
    { label: 'Vencidos', value: summary.overdue, help: 'Pasó la fecha de vencimiento de Helpeople y siguen abiertos.' },
  ]

  return (
    <section aria-label="Indicadores" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {kpis.map(({ label, value, help }) => (
        <Paper key={label} variant="outlined" className="rounded-lg p-4">
          <Typography variant="caption" className="font-medium uppercase tracking-wide text-slate-500">{label}</Typography>
          <Typography component="p" variant="h4" className="font-semibold text-slate-900">{value}</Typography>
          <Typography component="p" variant="caption" className="text-slate-500">{help}</Typography>
        </Paper>
      ))}
    </section>
  )
}

export default CaseKpis
