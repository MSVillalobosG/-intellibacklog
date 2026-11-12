import HistoryOutlinedIcon from '@mui/icons-material/HistoryOutlined'
import { Box, Button, Typography } from '@mui/material'
import { formatDateTime } from '../data/caseDisplay'
import type { CaseHistoryEvent } from '../types/SupportCase'

const SHOWN = 5

/** Side card with the latest events of the case (read-only); the full timeline is in the Historial tab. */
function RecentActivityCard({ history, onOpenHistory }: { history?: CaseHistoryEvent[]; onOpenHistory: () => void }) {
  const events = [...(history ?? [])].reverse().slice(0, SHOWN)
  return (
    <Box className="rounded-xl border border-line bg-white p-4 shadow-card" aria-label="Trazabilidad reciente" role="region">
      <Typography component="h3" className="mb-3 flex items-center gap-2 border-b border-slate-100 pb-3 text-[17px] font-bold text-brand-dark">
        <HistoryOutlinedIcon className="text-brand" />Trazabilidad reciente
      </Typography>
      {events.length === 0 ? (
        <Typography className="text-xs text-slate-500">Aún no hay eventos. Cada cambio quedará registrado con fecha, responsable y valores anterior y nuevo.</Typography>
      ) : (
        <ol className="m-0 list-none space-y-3 p-0">
          {events.map((event) => (
            <li key={event.id}>
              <Typography className="text-[13px] font-semibold leading-snug text-slate-900">{event.title}</Typography>
              <Typography className="text-xs text-slate-500">{formatDateTime(event.at)} · {event.actor}</Typography>
            </li>
          ))}
        </ol>
      )}
      <Button size="small" onClick={onOpenHistory} className="mt-3" sx={{ textTransform: 'none', fontWeight: 600 }}>
        Ver historial completo ({history?.length ?? 0})
      </Button>
    </Box>
  )
}

export default RecentActivityCard
