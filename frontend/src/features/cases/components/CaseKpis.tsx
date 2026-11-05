import { Paper, Typography } from '@mui/material'
import { isActive } from '../data/caseIndicators'
import type { SupportCase } from '../types/SupportCase'

function CaseKpis({ cases }: { cases: SupportCase[] }) {
  const active = cases.filter(isActive)
  const kpis = [
    { label: 'Mis casos activos', value: String(active.length), help: 'Asignados a ti, sin cierre ni anulación.' },
    { label: 'Pendientes de atención', value: String(active.filter((c) => c.status === 'Asignado').length), help: 'Activos en estado «Asignado».' },
    { label: 'Pendientes de respuesta', value: String(active.filter((c) => c.status === 'Pendiente de tercero').length), help: 'Activos en estado «Pendiente de tercero».' },
    {
      label: 'Próximos a vencer',
      value: '—',
      help: 'No disponible: falta definir la regla de SLA y cargar la fecha de vencimiento (Base SN1).',
    },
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
